// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {AbstractReactive} from "@reactive/src/base/AbstractReactive.sol";
import {ISystemContract} from "@reactive/src/interfaces/ISystemContract.sol";
import {IKred} from "./interfaces/IKred.sol";

contract KredReactive is AbstractReactive {
    address public constant CRON_SOURCE = 0x0000000000000000000000000000000000fffFfF;

    uint256 public constant ANSWER_UPDATED = uint256(keccak256("AnswerUpdated(int256,uint256,uint256)"));
    uint256 public constant SYNC = uint256(keccak256("Sync(uint112,uint112)"));
    uint256 public constant SETTLED = uint256(keccak256("Settled(uint256,uint256,uint256)"));
    uint256 public constant MARKED_REFUNDABLE = uint256(keccak256("MarkedRefundable(uint256)"));

    uint8 public constant MAX_ATTEMPTS = 2;

    uint8 internal constant DROP_FINISHED = 1;
    uint8 internal constant DROP_DEADLINE = 2;

    enum SourceKind {
        Feed,
        Pool
    }

    struct MarketConfig {
        SourceKind kind;
        address source;
        uint8 feedDecimals;
        bool assetIsToken0;
        uint8 assetDecimals;
        uint8 quoteDecimals;
    }

    struct Market {
        SourceKind kind;
        address source;
        bool assetIsToken0;
        uint256 feedScale;
        uint256 assetScale;
        uint256 quoteScale;
        uint256 lastPrice;
        uint256 lastBlock;
    }

    struct Watch {
        uint32 marketId;
        bool above;
        uint40 lockTs;
        uint40 deadline;
        uint40 since;
        uint40 firedAt;
        uint8 attempts;
        bool exhausted;
        uint256 target;
    }

    address public immutable deployer;
    uint256 public immutable originChainId;
    uint256 public immutable holdSeconds;
    uint256 public immutable cronTopic;
    uint256 public immutable retryAfter;
    uint64 public immutable callbackGasLimit;

    address public kred;
    bool public cronActive;
    uint256 public streaks;

    uint32 public marketCount;
    mapping(uint32 => Market) public markets;

    mapping(uint256 => Watch) public watches;
    uint256[] public activeIds;
    mapping(uint256 => uint256) private idxPlusOne;

    event Tracked(uint256 indexed wagerId, uint32 indexed marketId);
    event Crossed(uint256 indexed wagerId, uint256 price);
    event Reset(uint256 indexed wagerId, uint256 price);
    event Fired(uint256 indexed wagerId, uint32 indexed marketId, uint8 attempt, uint256 triggerBlock);
    event Dropped(uint256 indexed wagerId, uint8 reason);

    error NotDeployer();
    error AlreadySet();
    error NoMarkets();
    error BadConfig();

    constructor(
        uint256 originChainId_,
        MarketConfig[] memory markets_,
        uint256 holdSeconds_,
        uint256 cronTopic_,
        uint256 retryAfter_,
        uint64 callbackGasLimit_
    ) payable {
        require(markets_.length > 0, NoMarkets());
        require(holdSeconds_ > 0 && cronTopic_ != 0 && callbackGasLimit_ > 0, BadConfig());

        deployer = msg.sender;
        originChainId = originChainId_;
        holdSeconds = holdSeconds_;
        cronTopic = cronTopic_;
        retryAfter = retryAfter_;
        callbackGasLimit = callbackGasLimit_;

        for (uint256 i; i < markets_.length; ++i) {
            MarketConfig memory c = markets_[i];
            // forge-lint: disable-next-line(require-revert-in-loop)
            require(c.source != address(0), IKred.ZeroAddress());

            Market storage m = markets[uint32(i + 1)];
            m.kind = c.kind;
            m.source = c.source;

            if (c.kind == SourceKind.Feed) {
                // forge-lint: disable-next-line(require-revert-in-loop)
                require(c.feedDecimals <= 18, BadConfig());
                m.feedScale = 10 ** (18 - c.feedDecimals);
            } else {
                // forge-lint: disable-next-line(require-revert-in-loop)
                require(c.assetDecimals <= 18 && c.quoteDecimals <= 18, BadConfig());
                m.assetIsToken0 = c.assetIsToken0;
                m.assetScale = 10 ** (18 - c.assetDecimals);
                m.quoteScale = 10 ** (18 - c.quoteDecimals);
            }

            uint256 topic;
            if (c.kind == SourceKind.Feed) {
                topic = ANSWER_UPDATED;
            } else {
                topic = SYNC;
            }
            SYSTEM.subscribe(originChainId_, c.source, topic, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        }
        marketCount = uint32(markets_.length);
    }

    function setKred(address kred_) external {
        require(msg.sender == deployer, NotDeployer());
        require(kred == address(0), AlreadySet());
        require(kred_ != address(0), IKred.ZeroAddress());
        kred = kred_;

        SYSTEM.subscribe(
            originChainId,
            kred_,
            uint256(IKred.WagerCreated.selector),
            REACTIVE_IGNORE,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
        SYSTEM.subscribe(originChainId, kred_, SETTLED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(originChainId, kred_, MARKED_REFUNDABLE, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    function coverDebt() external {
        _coverDebt();
    }

    function activeCount() external view returns (uint256) {
        return activeIds.length;
    }

    function react(LogRecord calldata log_) external onlySystem {
        if (log_.chainId == block.chainid && log_.contractAddress == CRON_SOURCE) {
            if (log_.topic0 == cronTopic) _onTick();
            return;
        }

        if (log_.chainId != originChainId) return;

        if (log_.contractAddress == kred) {
            if (log_.topic0 == uint256(IKred.WagerCreated.selector)) {
                _onWagerCreated(log_);
            } else if (log_.topic0 == SETTLED || log_.topic0 == MARKED_REFUNDABLE) {
                _drop(log_.topic1, DROP_FINISHED);
                _syncCron();
            }
            return;
        }

        uint32 mId = _marketOf(log_.contractAddress);
        if (mId == 0) return;
        Market storage m = markets[mId];

        if (m.kind == SourceKind.Feed && log_.topic0 == ANSWER_UPDATED) {
            int256 answer = int256(log_.topic1);
            if (answer <= 0) return;
            uint256 raw = uint256(answer);
            if (raw > type(uint256).max / m.feedScale) return;
            _onPrice(mId, raw * m.feedScale, log_.blockNumber);
        } else if (m.kind == SourceKind.Pool && log_.topic0 == SYNC) {
            (uint112 r0, uint112 r1) = abi.decode(log_.data, (uint112, uint112));

            uint256 assetR;
            uint256 quoteR;
            if (m.assetIsToken0) {
                assetR = uint256(r0);
                quoteR = uint256(r1);
            } else {
                assetR = uint256(r1);
                quoteR = uint256(r0);
            }
            if (assetR == 0 || quoteR == 0) return;
            uint256 price = (quoteR * m.quoteScale * 1e18) / (assetR * m.assetScale);
            _onPrice(mId, price, log_.blockNumber);
        }
    }

    function _onWagerCreated(LogRecord calldata log_) internal {
        uint256 wagerId = log_.topic1;
        uint32 mId = uint32(log_.topic2);
        if (mId == 0 || mId > marketCount || idxPlusOne[wagerId] != 0) return;

        (IKred.Direction direction, uint256 target, uint40 lockTs, uint40 deadline) =
            abi.decode(log_.data, (IKred.Direction, uint256, uint40, uint40));

        Watch storage w = watches[wagerId];
        w.marketId = mId;
        w.above = direction == IKred.Direction.Above;
        w.target = target;
        w.lockTs = lockTs;
        w.deadline = deadline;

        activeIds.push(wagerId);
        idxPlusOne[wagerId] = activeIds.length;
        emit Tracked(wagerId, mId);

        uint256 last = markets[mId].lastPrice;
        if (last != 0 && _beyond(w, last)) {
            _startStreak(w);
            emit Crossed(wagerId, last);
        }

        _syncCron();
    }

    function _onPrice(uint32 mId, uint256 price, uint256 blockNo) internal {
        Market storage m = markets[mId];
        m.lastPrice = price;
        m.lastBlock = blockNo;
        uint256 now_ = block.timestamp;

        for (uint256 i = activeIds.length; i > 0; --i) {
            uint256 id = activeIds[i - 1];
            Watch storage w = watches[id];
            if (w.marketId != mId) continue;

            if (now_ >= w.deadline) {
                _drop(id, DROP_DEADLINE);
                continue;
            }

            bool beyond = _beyond(w, price);
            if (beyond && w.since == 0) {
                _startStreak(w);
                emit Crossed(id, price);
            } else if (!beyond && w.since != 0) {
                _endStreak(w);
                emit Reset(id, price);
            }
        }

        _syncCron();
    }

    function _onTick() internal {
        uint256 now_ = block.timestamp;

        for (uint256 i = activeIds.length; i > 0; --i) {
            uint256 id = activeIds[i - 1];
            // forge-lint: disable-next-line(block-timestamp)
            if (now_ >= watches[id].deadline) _drop(id, DROP_DEADLINE);
        }

        uint32 mc = marketCount;
        uint256[][] memory batches = new uint256[][](uint256(mc) + 1);
        uint256 n = activeIds.length;

        for (uint32 mId = 1; mId <= mc; ++mId) {
            uint256[] memory buf = new uint256[](n);
            uint256 count = 0;

            for (uint256 i; i < n; ++i) {
                uint256 id = activeIds[i];
                Watch storage w = watches[id];
                if (w.marketId != mId || !_ready(w, now_)) continue;

                w.firedAt = uint40(now_);
                w.attempts += 1;
                if (w.attempts >= MAX_ATTEMPTS) {
                    w.exhausted = true;
                    streaks -= 1;
                }
                buf[count++] = id;
                emit Fired(id, mId, w.attempts, markets[mId].lastBlock);
            }

            if (count > 0) {
                uint256[] memory ids = new uint256[](count);
                for (uint256 j; j < count; ++j) {
                    ids[j] = buf[j];
                }
                batches[mId] = ids;
            }
        }

        for (uint32 mId = 1; mId <= mc; ++mId) {
            if (batches[mId].length > 0) _requestSettle(batches[mId], markets[mId].lastBlock);
        }

        _syncCron();
    }

    function _beyond(Watch storage w, uint256 price) internal view returns (bool) {
        if (w.above) {
            return price > w.target;
        } else {
            return price < w.target;
        }
    }

    function _ready(Watch storage w, uint256 now_) internal view returns (bool) {
        if (w.since == 0 || now_ < w.lockTs) return false;

        uint256 start;
        if (w.since > w.lockTs) {
            start = w.since;
        } else {
            start = w.lockTs;
        }

        if (now_ - start < holdSeconds) return false;
        if (w.firedAt != 0) {
            if (w.attempts >= MAX_ATTEMPTS) return false;
            if (now_ < uint256(w.firedAt) + retryAfter) return false;
        }
        return true;
    }

    function _startStreak(Watch storage w) internal {
        w.since = uint40(block.timestamp);
        streaks += 1;
    }

    function _endStreak(Watch storage w) internal {
        if (!w.exhausted) streaks -= 1;
        w.since = 0;
        w.firedAt = 0;
        w.attempts = 0;
        w.exhausted = false;
    }

    function _requestSettle(uint256[] memory ids, uint256 triggerBlock) internal {
        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: originChainId,
                recipient: kred,
                gasLimit: callbackGasLimit,
                payload: abi.encodeCall(IKred.settleYes, (address(0), ids, triggerBlock))
            })
        );
    }

    function _marketOf(address source) internal view returns (uint32) {
        for (uint32 mId = 1; mId <= marketCount; ++mId) {
            if (markets[mId].source == source) return mId;
        }
        return 0;
    }

    function _drop(uint256 id, uint8 reason) internal {
        uint256 ip = idxPlusOne[id];
        if (ip == 0) return;
        Watch storage w = watches[id];
        if (w.since != 0 && !w.exhausted) streaks -= 1;
        uint256 last = activeIds[activeIds.length - 1];
        activeIds[ip - 1] = last;
        idxPlusOne[last] = ip;
        activeIds.pop();
        delete idxPlusOne[id];
        delete watches[id];
        emit Dropped(id, reason);
    }

    function _syncCron() internal {
        if (streaks > 0) _startCron();
        else _stopCron();
    }

    function _startCron() internal {
        if (cronActive) return;
        cronActive = true;
        SYSTEM.subscribe(block.chainid, CRON_SOURCE, cronTopic, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        cronActive = true;
    }

    function _stopCron() internal {
        if (!cronActive) return;
        cronActive = false;
        SYSTEM.unsubscribe(block.chainid, CRON_SOURCE, cronTopic, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        cronActive = false;
    }
}
