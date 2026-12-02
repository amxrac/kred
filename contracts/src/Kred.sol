// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IKred} from "./interfaces/IKred.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IPayable} from "@reactive/src/interfaces/IPayable.sol";
import {AbstractCallback} from "@reactive/src/base/AbstractCallback.sol";

contract Kred is IKred, AbstractCallback {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Open,
        Settled,
        Refundable
    }

    enum Mode {
        OneVOne,
        Group
    }

    enum Duration {
        TenMinutes,
        OneDay,
        ThreeDays,
        SevenDays
    }

    enum Side {
        None,
        Yes,
        No
    }

    enum SourceType {
        Feed,
        Pool
    }

    struct Wager {
        address creator;
        uint32 marketId;
        IKred.Direction direction;
        Side winner;
        Mode mode;
        Duration duration;
        Status status;
        address invitee;
        uint40 lockTs;
        uint40 deadline;
        uint16 playerCount;
        uint256 target;
        uint128 totalYes;
        uint128 totalNo;
    }

    struct Player {
        Side side;
        bool claimed;
        uint128 stake;
    }

    struct Market {
        SourceType sourceType;
        address source;
        string label;
    }

    uint256 public constant JOIN_WINDOW = 30 minutes;
    uint16 public constant MAX_ACTIVE_PER_MARKET = 20;
    uint32 public constant MIN_STAKE = 1e6;
    IERC20 public immutable usdc;

    uint256 public nextWagerId;
    uint32 public marketCount;

    mapping(uint256 => Wager) private wagers;
    mapping(uint256 => mapping(address => Player)) public players;
    mapping(uint32 => Market) public markets;
    mapping(uint32 => uint16) public activeCount;

    event MarketListed(uint32 indexed marketId, SourceType sourceType, address source, string label);
    event Joined(uint256 indexed wagerId, address indexed player, Side side, uint256 stake);
    event StakeIncreased(uint256 indexed wagerId, address indexed player, uint256 amount);
    event Settled(uint256 indexed wagerId, uint256 triggerBlock, uint256 settleBlock);
    event Claimed(uint256 indexed wagerId, address indexed player, uint256 amount);
    event Refunded(uint256 indexed wagerId, address indexed player, uint256 amount);
    event MarkedRefundable(uint256 indexed wagerId);

    /// Target must be greater than zero.
    error InvalidTarget();

    /// Markets cannot be zero.
    error NoMarkets();

    /// Market is full.
    error MarketFull();

    /// Side cannot be None.
    error InvalidSide();

    /// Invalid Invitee address.
    error InvalidInvitee();

    /// Unknown market ID.
    error UnknownMarket();

    /// Wager not open.
    error NotOpen();

    /// Lock time in the future.
    error BeforeLock();

    /// Deadline in the future.
    error BeforeDeadline();

    /// Stake must be greater than or equal to 1 USDC.
    error StakeTooLow();

    /// Lock time in the past.
    error AfterLock();

    /// Already joined wager.
    error AlreadyJoined();

    /// Seat taken by another player.
    error SeatTaken();

    /// Player not invited.
    error NotInvited();

    /// Stake must match creator stake.
    error StakeMismatch();

    /// Player side must be opposite creator side.
    error WrongSide();

    /// Wager must be a group wager.
    error NotGroup();

    /// Wager was not joined.
    error NotJoined();

    /// Wager not settled.
    error NotSettled();

    /// Not the winner.
    error NotWinner();

    /// Already claimed.
    error AlreadyClaimed();

    /// Not Refundable.
    error NotRefundable();

    constructor(IPayable callbackProxy_, address callbackSender_, IERC20 usdc_, Market[] memory markets_)
        payable
        AbstractCallback(callbackProxy_, callbackSender_)
    {
        require(address(usdc_) != address(0), ZeroAddress());
        require(markets_.length > 0, NoMarkets());
        usdc = usdc_;

        for (uint256 i; i < markets_.length; ++i) {
            // forge-lint: disable-next-line(require-revert-in-loop)
            require(markets_[i].source != address(0), IKred.ZeroAddress());
            uint32 id = uint32(i + 1);
            markets[id] = markets_[i];
            emit MarketListed(id, markets_[i].sourceType, markets_[i].source, markets_[i].label);
        }
        marketCount = uint32(markets_.length);
    }

    function createWager(
        uint32 marketId,
        IKred.Direction direction,
        Mode mode,
        Duration duration,
        uint256 target,
        Side side,
        uint128 stake,
        address invitee
    ) external returns (uint256 wagerId) {
        require(markets[marketId].source != address(0), UnknownMarket());
        require(activeCount[marketId] < MAX_ACTIVE_PER_MARKET, MarketFull());
        require(target > 0, InvalidTarget());
        require(side != Side.None, InvalidSide());
        require(stake >= MIN_STAKE, StakeTooLow());

        if (mode == Mode.Group) {
            require(invitee == address(0), InvalidInvitee());
        } else {
            require(invitee != msg.sender, InvalidInvitee());
        }

        // forge-lint: disable-next-line(block-timestamp)
        uint40 lockTs = uint40(block.timestamp + JOIN_WINDOW);
        uint40 deadline = lockTs + _durationSeconds(duration);

        wagerId = ++nextWagerId;
        Wager storage w = wagers[wagerId];

        w.creator = msg.sender;
        w.marketId = marketId;
        w.direction = direction;
        w.mode = mode;
        w.duration = duration;
        w.status = Status.Open;
        w.invitee = invitee;
        w.lockTs = lockTs;
        w.deadline = deadline;
        w.target = target;
        w.playerCount = 1;
        if (side == Side.Yes) {
            w.totalYes = stake;
        } else {
            w.totalNo = stake;
        }

        players[wagerId][msg.sender] = Player({side: side, claimed: false, stake: stake});

        activeCount[marketId] += 1;

        usdc.safeTransferFrom(msg.sender, address(this), stake);
        emit WagerCreated(wagerId, marketId, direction, target, lockTs, deadline);
        emit Joined(wagerId, msg.sender, side, stake);
    }

    function join(uint256 wagerId, Side side, uint128 stake) external {
        Wager storage w = wagers[wagerId];
        Player storage p = players[wagerId][msg.sender];

        require(w.status == Status.Open, NotOpen());
        require(block.timestamp < w.lockTs, AfterLock());
        require(p.side == Side.None, AlreadyJoined());
        require(stake >= MIN_STAKE, StakeTooLow());
        require(side != Side.None, InvalidSide());

        if (w.mode == Mode.OneVOne) {
            require(w.playerCount == 1, SeatTaken());
            require(w.invitee == address(0) || w.invitee == msg.sender, NotInvited());

            Player storage creator = players[wagerId][w.creator];
            require(side != creator.side, WrongSide());
            require(stake == creator.stake, StakeMismatch());
        }

        w.playerCount += 1;
        p.side = side;
        p.stake = stake;

        if (side == Side.Yes) {
            w.totalYes += stake;
        } else {
            w.totalNo += stake;
        }

        usdc.safeTransferFrom(msg.sender, address(this), stake);

        emit Joined(wagerId, msg.sender, side, stake);
    }

    function increaseStake(uint256 wagerId, uint128 amount) external {
        Wager storage w = wagers[wagerId];
        Player storage p = players[wagerId][msg.sender];

        require(w.status == Status.Open, NotOpen());
        // forge-lint: disable-next-line(block-timestamp)
        require(block.timestamp < w.lockTs, AfterLock());
        require(w.mode == Mode.Group, NotGroup());
        require(p.side != Side.None, NotJoined());
        require(amount >= MIN_STAKE, StakeTooLow());

        p.stake += amount;
        if (p.side == Side.Yes) {
            w.totalYes += amount;
        } else {
            w.totalNo += amount;
        }

        usdc.safeTransferFrom(msg.sender, address(this), amount);

        emit StakeIncreased(wagerId, msg.sender, amount);
    }

    function finalize(uint256 wagerId) external {
        _finalize(wagerId);
    }

    function claim(uint256 wagerId) external returns (uint256 payout) {
        Wager storage w = wagers[wagerId];
        Player storage p = players[wagerId][msg.sender];

        if (w.status == Status.Open) {
            _finalize(wagerId);
        }

        require(w.status == Status.Settled, NotSettled());
        require(p.side == w.winner, NotWinner());
        require(!p.claimed, AlreadyClaimed());

        uint256 pot = uint256(w.totalYes) + w.totalNo;

        uint256 totalWin;
        if (w.winner == Side.Yes) {
            totalWin = w.totalYes;
        } else {
            totalWin = w.totalNo;
        }

        payout = (uint256(p.stake) * pot) / totalWin;
        p.claimed = true;

        usdc.safeTransfer(msg.sender, payout);

        emit Claimed(wagerId, msg.sender, payout);
    }

    function refund(uint256 wagerId) external returns (uint256 amount) {
        Wager storage w = wagers[wagerId];
        Player storage p = players[wagerId][msg.sender];

        if (w.status == Status.Open) {
            _finalize(wagerId);
        }

        require(w.status == Status.Refundable, NotRefundable());
        require(p.side != Side.None, NotJoined());
        require(!p.claimed, AlreadyClaimed());

        amount = p.stake;
        p.claimed = true;

        usdc.safeTransfer(msg.sender, amount);

        emit Refunded(wagerId, msg.sender, amount);
    }

    function settleYes(address reactive, uint256[] calldata wagerIds, uint256 triggerBlock)
        external
        onlyServiceProvider
        onlyCallbackSender(reactive)
    {
        for (uint256 i; i < wagerIds.length; ++i) {
            uint256 wagerId = wagerIds[i];
            Wager storage w = wagers[wagerId];

            if (w.status != Status.Open) {
                continue;
            }

            // forge-lint: disable-next-line(block-timestamp)
            if (block.timestamp < w.lockTs) {
                continue;
            }

            // forge-lint: disable-next-line(block-timestamp)
            if (block.timestamp >= w.deadline) {
                continue;
            }

            if (w.totalYes == 0 || w.totalNo == 0) {
                continue;
            }

            w.winner = Side.Yes;
            w.status = Status.Settled;
            activeCount[w.marketId] -= 1;

            emit Settled(wagerId, triggerBlock, block.number);
        }
    }

    function _finalize(uint256 wagerId) internal {
        Wager storage w = wagers[wagerId];
        require(w.status == Status.Open, NotOpen());
        // forge-lint: disable-next-line(block-timestamp)
        require(block.timestamp >= w.lockTs, BeforeLock());

        if (w.totalYes == 0 || w.totalNo == 0) {
            w.status = Status.Refundable;
            emit MarkedRefundable(wagerId);
        } else {
            // forge-lint: disable-next-line(block-timestamp)
            require(block.timestamp >= w.deadline, BeforeDeadline());
            w.winner = Side.No;
            w.status = Status.Settled;
            emit Settled(wagerId, 0, block.number);
        }

        activeCount[w.marketId] -= 1;
    }

    function _durationSeconds(Duration d) internal pure returns (uint40) {
        if (d == Duration.TenMinutes) return 10 minutes;
        if (d == Duration.OneDay) return 1 days;
        if (d == Duration.ThreeDays) return 3 days;
        return 7 days;
    }

    function getWager(uint256 wagerId) external view returns (Wager memory) {
        return wagers[wagerId];
    }
}
