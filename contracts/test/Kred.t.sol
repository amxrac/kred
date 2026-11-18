// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {IPayable} from "@reactive/src/interfaces/IPayable.sol";
import {AbstractPayer} from "@reactive/src/base/AbstractPayer.sol";
import {AbstractCallback} from "@reactive/src/base/AbstractCallback.sol";
import {Kred} from "../src/Kred.sol";
import {IKred} from "../src/interfaces/IKred.sol";
import {MockToken} from "../src/mocks/MockToken.sol";
import {MockSystem} from "./harness/MockSystem.sol";

contract KredTest is Test {
    Kred internal kred;
    MockToken internal usdc;
    MockSystem internal proxy;

    address internal reactive = makeAddr("reactive");
    address internal feed = makeAddr("feed");
    address internal pair = makeAddr("pair");
    address internal liz = makeAddr("liz");
    address internal jude = makeAddr("jude");
    address internal yaz = makeAddr("yaz");
    address internal praise = makeAddr("praise");

    uint32 internal constant FEED_MARKET = 1;
    uint32 internal constant POOL_MARKET = 2;
    uint256 internal constant TARGET = 2100e18;
    uint128 internal constant STAKE = 100e6;
    uint256 internal constant MINT = 1_000_000e6;
    uint256 internal constant TRIGGER_BLOCK = 777;
    uint128 internal constant MIN = 1e6;

    function setUp() public {
        usdc = new MockToken("Mock USDC", "USDC", 6);
        proxy = new MockSystem();
        kred = new Kred(IPayable(payable(address(proxy))), reactive, IERC20(address(usdc)), _markets());

        address[4] memory users = [liz, jude, yaz, praise];
        for (uint256 i; i < users.length; ++i) {
            usdc.mint(users[i], MINT);
            vm.prank(users[i]);
            usdc.approve(address(kred), type(uint256).max);
        }
    }

    function _markets() internal view returns (Kred.Market[] memory m) {
        m = new Kred.Market[](2);
        m[0] = Kred.Market(Kred.SourceType.Feed, feed, "DEMO / USD feed");
        m[1] = Kred.Market(Kred.SourceType.Pool, pair, "DEMO / USDC pool");
    }

    function _create(address creator, Kred.Mode mode, Kred.Side side, uint128 stake, address invitee)
        internal
        returns (uint256 id)
    {
        vm.prank(creator);
        id = kred.createWager(
            FEED_MARKET, IKred.Direction.Above, mode, Kred.Duration.OneDay, TARGET, side, stake, invitee
        );
    }

    function _group(address creator, Kred.Side side, uint128 stake) internal returns (uint256) {
        return _create(creator, Kred.Mode.Group, side, stake, address(0));
    }

    function _oneVOne(address creator, Kred.Side side, address invitee) internal returns (uint256) {
        return _create(creator, Kred.Mode.OneVOne, side, STAKE, invitee);
    }

    function _join(address player, uint256 id, Kred.Side side, uint128 stake) internal {
        vm.prank(player);
        kred.join(id, side, stake);
    }

    function _matchedGroup() internal returns (uint256 id) {
        id = _group(liz, Kred.Side.Yes, STAKE);
        _join(jude, id, Kred.Side.No, STAKE);
    }

    function _toLock(uint256 id) internal {
        vm.warp(kred.getWager(id).lockTs);
    }

    function _toDeadline(uint256 id) internal {
        vm.warp(kred.getWager(id).deadline);
    }

    // the callback proxy is a mock (MockSystem)
    function _settleYes(uint256[] memory ids) internal {
        vm.prank(address(proxy));
        kred.settleYes(reactive, ids, TRIGGER_BLOCK);
    }

    function _ids(uint256 id) internal pure returns (uint256[] memory a) {
        a = new uint256[](1);
        a[0] = id;
    }

    function _status(uint256 id) internal view returns (uint8) {
        return uint8(kred.getWager(id).status);
    }

    function _winner(uint256 id) internal view returns (uint8) {
        return uint8(kred.getWager(id).winner);
    }

    function test_Constructor_SetsState() public view {
        assertEq(address(kred.usdc()), address(usdc));
        assertEq(kred.marketCount(), 2);
        assertEq(kred.nextWagerId(), 0);

        (Kred.SourceType t, address src, string memory label) = kred.markets(FEED_MARKET);
        assertEq(uint8(t), uint8(Kred.SourceType.Feed));
        assertEq(src, feed);
        assertEq(label, "DEMO / USD feed");

        (t, src, label) = kred.markets(POOL_MARKET);
        assertEq(uint8(t), uint8(Kred.SourceType.Pool));
        assertEq(src, pair);
        assertEq(label, "DEMO / USDC pool");
    }

    function test_Constructor_EmitsMarketListed() public {
        Kred.Market[] memory m = _markets();
        vm.expectEmit(true, false, false, true);
        emit Kred.MarketListed(1, Kred.SourceType.Feed, feed, "DEMO / USD feed");
        vm.expectEmit(true, false, false, true);
        emit Kred.MarketListed(2, Kred.SourceType.Pool, pair, "DEMO / USDC pool");
        new Kred(IPayable(payable(address(proxy))), reactive, IERC20(address(usdc)), m);
    }

    function testRevert_Constructor_ZeroUsdc() public {
        Kred.Market[] memory m = _markets();
        vm.expectRevert(IKred.ZeroAddress.selector);
        new Kred(IPayable(payable(address(proxy))), reactive, IERC20(address(0)), m);
    }

    function testRevert_Constructor_NoMarkets() public {
        Kred.Market[] memory m = new Kred.Market[](0);
        vm.expectRevert(Kred.NoMarkets.selector);
        new Kred(IPayable(payable(address(proxy))), reactive, IERC20(address(usdc)), m);
    }

    function testRevert_Constructor_ZeroMarketSource() public {
        Kred.Market[] memory m = _markets();
        m[1].source = address(0);
        vm.expectRevert(IKred.ZeroAddress.selector);
        new Kred(IPayable(payable(address(proxy))), reactive, IERC20(address(usdc)), m);
    }

    function test_MinStake_Value() public view {
        assertEq(kred.MIN_STAKE(), MIN);
    }

    function test_MinStake_ExactlyMinAccepted() public {
        uint256 id = _group(liz, Kred.Side.Yes, MIN);
        _join(jude, id, Kred.Side.No, MIN);
        vm.prank(liz);
        kred.increaseStake(id, MIN);
        assertEq(kred.getWager(id).totalYes, 2 * MIN);
    }

    function test_CreateWager_Group_StoresWagerAndTakesStake() public {
        uint256 lizBefore = usdc.balanceOf(liz);
        uint40 lockTs = uint40(block.timestamp + kred.JOIN_WINDOW());
        uint40 deadline = lockTs + 1 days;

        vm.expectEmit(true, true, true, true, address(kred));
        emit IKred.WagerCreated(1, FEED_MARKET, IKred.Direction.Above, TARGET, lockTs, deadline);
        vm.expectEmit(true, true, true, true, address(kred));
        emit Kred.Joined(1, liz, Kred.Side.Yes, STAKE);
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);

        assertEq(id, 1);
        assertEq(kred.nextWagerId(), 1);

        Kred.Wager memory w = kred.getWager(id);
        assertEq(w.creator, liz);
        assertEq(w.marketId, FEED_MARKET);
        assertEq(uint8(w.direction), uint8(IKred.Direction.Above));
        assertEq(uint8(w.winner), uint8(Kred.Side.None));
        assertEq(uint8(w.mode), uint8(Kred.Mode.Group));
        assertEq(uint8(w.duration), uint8(Kred.Duration.OneDay));
        assertEq(uint8(w.status), uint8(Kred.Status.Open));
        assertEq(w.invitee, address(0));
        assertEq(w.lockTs, lockTs);
        assertEq(w.deadline, deadline);
        assertEq(w.playerCount, 1);
        assertEq(w.target, TARGET);
        assertEq(w.totalYes, STAKE);
        assertEq(w.totalNo, 0);

        (Kred.Side side, bool claimed, uint128 stake) = kred.players(id, liz);
        assertEq(uint8(side), uint8(Kred.Side.Yes));
        assertFalse(claimed);
        assertEq(stake, STAKE);

        assertEq(kred.activeCount(FEED_MARKET), 1);
        assertEq(usdc.balanceOf(liz), lizBefore - STAKE);
        assertEq(usdc.balanceOf(address(kred)), STAKE);
    }

    function test_CreateWager_SideNo_CountsTowardNo() public {
        uint256 id = _group(liz, Kred.Side.No, STAKE);
        Kred.Wager memory w = kred.getWager(id);
        assertEq(w.totalNo, STAKE);
        assertEq(w.totalYes, 0);
    }

    function test_CreateWager_IdsIncrement() public {
        assertEq(_group(liz, Kred.Side.Yes, STAKE), 1);
        assertEq(_group(jude, Kred.Side.No, STAKE), 2);
        assertEq(kred.nextWagerId(), 2);
    }

    function test_CreateWager_DurationsSetDeadline() public {
        _assertDuration(Kred.Duration.TenMinutes, 10 minutes);
        _assertDuration(Kred.Duration.OneDay, 1 days);
        _assertDuration(Kred.Duration.ThreeDays, 3 days);
        _assertDuration(Kred.Duration.SevenDays, 7 days);
    }

    function _assertDuration(Kred.Duration d, uint256 secs) internal {
        vm.prank(liz);
        uint256 id = kred.createWager(
            FEED_MARKET, IKred.Direction.Below, Kred.Mode.Group, d, TARGET, Kred.Side.No, STAKE, address(0)
        );
        Kred.Wager memory w = kred.getWager(id);
        assertEq(uint8(w.duration), uint8(d));
        assertEq(w.lockTs, block.timestamp + kred.JOIN_WINDOW());
        assertEq(w.deadline, uint256(w.lockTs) + secs);
    }

    function test_CreateWager_OneVOne_WithInvitee() public {
        uint256 id = _oneVOne(liz, Kred.Side.Yes, jude);
        Kred.Wager memory w = kred.getWager(id);
        assertEq(uint8(w.mode), uint8(Kred.Mode.OneVOne));
        assertEq(w.invitee, jude);
    }

    function test_CreateWager_OneVOne_OpenToAnyone() public {
        uint256 id = _oneVOne(liz, Kred.Side.Yes, address(0));
        assertEq(kred.getWager(id).invitee, address(0));
    }

    function test_CreateWager_MarketsHaveIndependentCaps() public {
        uint16 max = kred.MAX_ACTIVE_PER_MARKET();
        for (uint256 i; i < max; ++i) {
            _group(liz, Kred.Side.Yes, MIN);
        }
        vm.prank(liz);
        kred.createWager(
            POOL_MARKET,
            IKred.Direction.Above,
            Kred.Mode.Group,
            Kred.Duration.OneDay,
            TARGET,
            Kred.Side.Yes,
            MIN,
            address(0)
        );
        assertEq(kred.activeCount(FEED_MARKET), max);
        assertEq(kred.activeCount(POOL_MARKET), 1);
    }

    function testRevert_CreateWager_UnknownMarket() public {
        vm.expectRevert(Kred.UnknownMarket.selector);
        vm.prank(liz);
        kred.createWager(
            0, IKred.Direction.Above, Kred.Mode.Group, Kred.Duration.OneDay, TARGET, Kred.Side.Yes, STAKE, address(0)
        );

        vm.expectRevert(Kred.UnknownMarket.selector);
        vm.prank(liz);
        kred.createWager(
            3, IKred.Direction.Above, Kred.Mode.Group, Kred.Duration.OneDay, TARGET, Kred.Side.Yes, STAKE, address(0)
        );
    }

    function testRevert_CreateWager_MarketFull() public {
        uint16 max = kred.MAX_ACTIVE_PER_MARKET();
        for (uint256 i; i < max; ++i) {
            _group(liz, Kred.Side.Yes, MIN);
        }
        vm.expectRevert(Kred.MarketFull.selector);
        vm.prank(liz);
        kred.createWager(
            FEED_MARKET,
            IKred.Direction.Above,
            Kred.Mode.Group,
            Kred.Duration.OneDay,
            TARGET,
            Kred.Side.Yes,
            1,
            address(0)
        );
    }

    function testRevert_CreateWager_ZeroTarget() public {
        vm.expectRevert(Kred.InvalidTarget.selector);
        vm.prank(liz);
        kred.createWager(
            FEED_MARKET,
            IKred.Direction.Above,
            Kred.Mode.Group,
            Kred.Duration.OneDay,
            0,
            Kred.Side.Yes,
            STAKE,
            address(0)
        );
    }

    function testRevert_CreateWager_SideNone() public {
        vm.expectRevert(Kred.InvalidSide.selector);
        vm.prank(liz);
        kred.createWager(
            FEED_MARKET,
            IKred.Direction.Above,
            Kred.Mode.Group,
            Kred.Duration.OneDay,
            TARGET,
            Kred.Side.None,
            STAKE,
            address(0)
        );
    }

    function testRevert_CreateWager_StakeTooLow() public {
        vm.expectRevert(Kred.StakeTooLow.selector);
        vm.prank(liz);
        kred.createWager(
            FEED_MARKET,
            IKred.Direction.Above,
            Kred.Mode.Group,
            Kred.Duration.OneDay,
            TARGET,
            Kred.Side.Yes,
            0,
            address(0)
        );
    }

    function testRevert_CreateWager_GroupWithInvitee() public {
        vm.expectRevert(Kred.InvalidInvitee.selector);
        vm.prank(liz);
        kred.createWager(
            FEED_MARKET,
            IKred.Direction.Above,
            Kred.Mode.Group,
            Kred.Duration.OneDay,
            TARGET,
            Kred.Side.Yes,
            STAKE,
            jude
        );
    }

    function testRevert_CreateWager_OneVOneInvitesSelf() public {
        vm.expectRevert(Kred.InvalidInvitee.selector);
        vm.prank(liz);
        kred.createWager(
            FEED_MARKET,
            IKred.Direction.Above,
            Kred.Mode.OneVOne,
            Kred.Duration.OneDay,
            TARGET,
            Kred.Side.Yes,
            STAKE,
            liz
        );
    }

    function testRevert_CreateWager_InsufficientAllowance() public {
        vm.prank(yaz);
        usdc.approve(address(kred), 0);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(kred), 0, uint256(STAKE))
        );
        vm.prank(yaz);
        kred.createWager(
            FEED_MARKET,
            IKred.Direction.Above,
            Kred.Mode.Group,
            Kred.Duration.OneDay,
            TARGET,
            Kred.Side.Yes,
            STAKE,
            address(0)
        );
    }

    function testRevert_CreateWager_StakeBelowMin() public {
        vm.expectRevert(Kred.StakeTooLow.selector);
        vm.prank(liz);
        kred.createWager(
            FEED_MARKET,
            IKred.Direction.Above,
            Kred.Mode.Group,
            Kred.Duration.OneDay,
            TARGET,
            Kred.Side.Yes,
            MIN - 1,
            address(0)
        );
    }

    function test_Join_Group_AnySideAnyStake() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);

        vm.expectEmit(true, true, true, true, address(kred));
        emit Kred.Joined(id, jude, Kred.Side.No, 250e6);
        _join(jude, id, Kred.Side.No, 250e6);
        _join(yaz, id, Kred.Side.Yes, 50e6);

        Kred.Wager memory w = kred.getWager(id);
        assertEq(w.playerCount, 3);
        assertEq(w.totalYes, STAKE + 50e6);
        assertEq(w.totalNo, 250e6);
        (Kred.Side side,, uint128 stake) = kred.players(id, jude);
        assertEq(uint8(side), uint8(Kred.Side.No));
        assertEq(stake, 250e6);
        assertEq(usdc.balanceOf(address(kred)), STAKE + 250e6 + 50e6);
    }

    function test_Join_OneVOne_Open() public {
        uint256 id = _oneVOne(liz, Kred.Side.Yes, address(0));
        _join(jude, id, Kred.Side.No, STAKE);
        Kred.Wager memory w = kred.getWager(id);
        assertEq(w.playerCount, 2);
        assertEq(w.totalNo, STAKE);
    }

    function test_Join_OneVOne_Invited() public {
        uint256 id = _oneVOne(liz, Kred.Side.Yes, jude);
        _join(jude, id, Kred.Side.No, STAKE);
        assertEq(kred.getWager(id).playerCount, 2);
    }

    function testRevert_Join_UnknownWager() public {
        vm.expectRevert(Kred.NotOpen.selector);
        _join(jude, 999, Kred.Side.No, STAKE);
    }

    function testRevert_Join_SettledWager() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        _settleYes(_ids(id));
        vm.expectRevert(Kred.NotOpen.selector);
        _join(yaz, id, Kred.Side.No, STAKE);
    }

    function testRevert_Join_AtLock() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        _toLock(id);
        vm.expectRevert(Kred.AfterLock.selector);
        _join(jude, id, Kred.Side.No, STAKE);
    }

    function testRevert_Join_AlreadyJoined() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        vm.expectRevert(Kred.AlreadyJoined.selector);
        _join(liz, id, Kred.Side.No, STAKE);
    }

    function testRevert_Join_StakeTooLow() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        vm.expectRevert(Kred.StakeTooLow.selector);
        _join(jude, id, Kred.Side.No, 0);
    }

    function testRevert_Join_SideNone() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        vm.expectRevert(Kred.InvalidSide.selector);
        _join(jude, id, Kred.Side.None, STAKE);
    }

    function testRevert_Join_OneVOne_SeatTaken() public {
        uint256 id = _oneVOne(liz, Kred.Side.Yes, address(0));
        _join(jude, id, Kred.Side.No, STAKE);
        vm.expectRevert(Kred.SeatTaken.selector);
        _join(yaz, id, Kred.Side.No, STAKE);
    }

    function testRevert_Join_OneVOne_NotInvited() public {
        uint256 id = _oneVOne(liz, Kred.Side.Yes, jude);
        vm.expectRevert(Kred.NotInvited.selector);
        _join(yaz, id, Kred.Side.No, STAKE);
    }

    function testRevert_Join_OneVOne_WrongSide() public {
        uint256 id = _oneVOne(liz, Kred.Side.Yes, address(0));
        vm.expectRevert(Kred.WrongSide.selector);
        _join(jude, id, Kred.Side.Yes, STAKE);
    }

    function testRevert_Join_OneVOne_StakeMismatch() public {
        uint256 id = _oneVOne(liz, Kred.Side.Yes, address(0));
        vm.expectRevert(Kred.StakeMismatch.selector);
        _join(jude, id, Kred.Side.No, STAKE + 1);
    }

    function testRevert_Join_StakeBelowMin() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        vm.expectRevert(Kred.StakeTooLow.selector);
        _join(jude, id, Kred.Side.No, MIN - 1);
    }

    function test_IncreaseStake_BothSides() public {
        uint256 id = _matchedGroup();

        vm.expectEmit(true, true, true, true, address(kred));
        emit Kred.StakeIncreased(id, liz, 50e6);
        vm.prank(liz);
        kred.increaseStake(id, 50e6);

        vm.prank(jude);
        kred.increaseStake(id, 20e6);

        Kred.Wager memory w = kred.getWager(id);
        assertEq(w.totalYes, STAKE + 50e6);
        assertEq(w.totalNo, STAKE + 20e6);
        (,, uint128 lizStake) = kred.players(id, liz);
        assertEq(lizStake, STAKE + 50e6);
        assertEq(usdc.balanceOf(address(kred)), 2 * STAKE + 70e6);
    }

    function testRevert_IncreaseStake_UnknownWager() public {
        vm.expectRevert(Kred.NotOpen.selector);
        vm.prank(liz);
        kred.increaseStake(999, 1);
    }

    function testRevert_IncreaseStake_AtLock() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        vm.expectRevert(Kred.AfterLock.selector);
        vm.prank(liz);
        kred.increaseStake(id, 1);
    }

    function testRevert_IncreaseStake_NotGroup() public {
        uint256 id = _oneVOne(liz, Kred.Side.Yes, address(0));
        vm.expectRevert(Kred.NotGroup.selector);
        vm.prank(liz);
        kred.increaseStake(id, 1);
    }

    function testRevert_IncreaseStake_NotJoined() public {
        uint256 id = _matchedGroup();
        vm.expectRevert(Kred.NotJoined.selector);
        vm.prank(yaz);
        kred.increaseStake(id, 1);
    }

    function testRevert_IncreaseStake_ZeroAmount() public {
        uint256 id = _matchedGroup();
        vm.expectRevert(Kred.StakeTooLow.selector);
        vm.prank(liz);
        kred.increaseStake(id, 0);
    }

    function testRevert_IncreaseStake_BelowMin() public {
        uint256 id = _matchedGroup();
        vm.expectRevert(Kred.StakeTooLow.selector);
        vm.prank(liz);
        kred.increaseStake(id, MIN - 1);
    }

    function test_Finalize_OneSided_MarksRefundable() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        _toLock(id);

        vm.expectEmit(true, true, true, true, address(kred));
        emit Kred.MarkedRefundable(id);
        kred.finalize(id);

        assertEq(_status(id), uint8(Kred.Status.Refundable));
        assertEq(kred.activeCount(FEED_MARKET), 0);
    }

    function test_Finalize_OneVOneUnmatched_MarksRefundable() public {
        uint256 id = _oneVOne(liz, Kred.Side.Yes, jude);
        _toLock(id);
        kred.finalize(id);
        assertEq(_status(id), uint8(Kred.Status.Refundable));
    }

    function test_Finalize_AtDeadline_NoWins() public {
        uint256 id = _matchedGroup();
        _toDeadline(id);

        vm.expectEmit(true, true, true, true, address(kred));
        emit Kred.Settled(id, 0, block.number);
        kred.finalize(id);

        assertEq(_status(id), uint8(Kred.Status.Settled));
        assertEq(_winner(id), uint8(Kred.Side.No));
        assertEq(kred.activeCount(FEED_MARKET), 0);
    }

    function testRevert_Finalize_UnknownWager() public {
        vm.expectRevert(Kred.NotOpen.selector);
        kred.finalize(999);
    }

    function testRevert_Finalize_BeforeLock() public {
        uint256 id = _matchedGroup();
        vm.expectRevert(Kred.BeforeLock.selector);
        kred.finalize(id);
    }

    function testRevert_Finalize_TwoSidedBeforeDeadline() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        vm.expectRevert(Kred.BeforeDeadline.selector);
        kred.finalize(id);
    }

    function testRevert_Finalize_Twice() public {
        uint256 id = _matchedGroup();
        _toDeadline(id);
        kred.finalize(id);
        vm.expectRevert(Kred.NotOpen.selector);
        kred.finalize(id);
    }

    function test_Finalize_FreesMarketSlot() public {
        uint16 max = kred.MAX_ACTIVE_PER_MARKET();
        uint256 first = _group(liz, Kred.Side.Yes, MIN);
        for (uint256 i = 1; i < max; ++i) {
            _group(liz, Kred.Side.Yes, MIN);
        }
        _toLock(first);
        kred.finalize(first);
        _group(liz, Kred.Side.Yes, MIN);
        assertEq(kred.activeCount(FEED_MARKET), max);
    }

    function test_Claim_NoWins_AutoFinalizes() public {
        uint256 id = _matchedGroup();
        _toDeadline(id);
        uint256 judeBefore = usdc.balanceOf(jude);

        vm.expectEmit(true, true, true, true, address(kred));
        emit Kred.Claimed(id, jude, 2 * STAKE);
        vm.prank(jude);
        uint256 payout = kred.claim(id);

        assertEq(payout, 2 * STAKE);
        assertEq(usdc.balanceOf(jude), judeBefore + 2 * STAKE);
        assertEq(_status(id), uint8(Kred.Status.Settled));
        assertEq(_winner(id), uint8(Kred.Side.No));
        (, bool claimed,) = kred.players(id, jude);
        assertTrue(claimed);
    }

    function test_Claim_AfterExplicitFinalize() public {
        uint256 id = _matchedGroup();
        _toDeadline(id);
        kred.finalize(id);
        vm.prank(jude);
        assertEq(kred.claim(id), 2 * STAKE);
    }

    function test_Claim_YesWins_AfterSettleYes() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        _settleYes(_ids(id));
        vm.prank(liz);
        assertEq(kred.claim(id), 2 * STAKE);
        assertEq(usdc.balanceOf(address(kred)), 0);
    }

    function test_Claim_GroupPayoutsAreProportional() public {
        uint256 id = _group(liz, Kred.Side.Yes, 100e6);
        _join(yaz, id, Kred.Side.Yes, 300e6);
        _join(jude, id, Kred.Side.No, 200e6);
        _toLock(id);
        _settleYes(_ids(id));

        // pot: 600. winning side 400
        vm.prank(liz);
        assertEq(kred.claim(id), 150e6);
        vm.prank(yaz);
        assertEq(kred.claim(id), 450e6);
        assertEq(usdc.balanceOf(address(kred)), 0);
    }

    function test_Claim_RoundingDustStaysInContract() public {
        uint256 id = _group(liz, Kred.Side.Yes, MIN);
        _join(yaz, id, Kred.Side.Yes, MIN);
        _join(praise, id, Kred.Side.Yes, MIN);
        _join(jude, id, Kred.Side.No, MIN);
        _toLock(id);
        _settleYes(_ids(id));

        vm.prank(liz);
        assertEq(kred.claim(id), 1_333_333);
        vm.prank(yaz);
        assertEq(kred.claim(id), 1_333_333);
        vm.prank(praise);
        assertEq(kred.claim(id), 1_333_333);
        assertEq(usdc.balanceOf(address(kred)), 1);
    }

    function testRevert_Claim_Loser() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        _settleYes(_ids(id));
        vm.expectRevert(Kred.NotWinner.selector);
        vm.prank(jude);
        kred.claim(id);
    }

    function testRevert_Claim_NonPlayer() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        _settleYes(_ids(id));
        vm.expectRevert(Kred.NotWinner.selector);
        vm.prank(praise);
        kred.claim(id);
    }

    function testRevert_Claim_Twice() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        _settleYes(_ids(id));
        vm.prank(liz);
        kred.claim(id);
        vm.expectRevert(Kred.AlreadyClaimed.selector);
        vm.prank(liz);
        kred.claim(id);
    }

    function testRevert_Claim_UnknownWager() public {
        vm.expectRevert(Kred.NotSettled.selector);
        vm.prank(liz);
        kred.claim(999);
    }

    function testRevert_Claim_RefundableWager_RollsBack() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        _toLock(id);
        vm.expectRevert(Kred.NotSettled.selector);
        vm.prank(liz);
        kred.claim(id);
        // the auto-finalize inside claim was reverted too
        assertEq(_status(id), uint8(Kred.Status.Open));
    }

    function testRevert_Claim_BeforeLock() public {
        uint256 id = _matchedGroup();
        vm.expectRevert(Kred.BeforeLock.selector);
        vm.prank(jude);
        kred.claim(id);
    }

    function testRevert_Claim_BeforeDeadline() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        vm.expectRevert(Kred.BeforeDeadline.selector);
        vm.prank(jude);
        kred.claim(id);
    }

    function test_Refund_OneSided_AutoFinalizes() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        _join(yaz, id, Kred.Side.Yes, 40e6);
        _toLock(id);
        uint256 lizBefore = usdc.balanceOf(liz);

        vm.expectEmit(true, true, true, true, address(kred));
        emit Kred.Refunded(id, liz, STAKE);
        vm.prank(liz);
        assertEq(kred.refund(id), STAKE);

        vm.prank(yaz);
        assertEq(kred.refund(id), 40e6);

        assertEq(usdc.balanceOf(liz), lizBefore + STAKE);
        assertEq(_status(id), uint8(Kred.Status.Refundable));
        assertEq(usdc.balanceOf(address(kred)), 0);
        (, bool claimed,) = kred.players(id, liz);
        assertTrue(claimed);
    }

    function test_Refund_OneVOneUnmatched() public {
        uint256 id = _oneVOne(liz, Kred.Side.Yes, jude);
        _toLock(id);
        vm.prank(liz);
        assertEq(kred.refund(id), STAKE);
    }

    function test_Refund_AfterExplicitFinalize() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        _toLock(id);
        kred.finalize(id);
        vm.prank(liz);
        assertEq(kred.refund(id), STAKE);
    }

    function testRevert_Refund_TwoSidedAfterDeadline_RollsBack() public {
        uint256 id = _matchedGroup();
        _toDeadline(id);
        vm.expectRevert(Kred.NotRefundable.selector);
        vm.prank(liz);
        kred.refund(id);
        assertEq(_status(id), uint8(Kred.Status.Open));
    }

    function testRevert_Refund_SettledByYes() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        _settleYes(_ids(id));
        vm.expectRevert(Kred.NotRefundable.selector);
        vm.prank(jude);
        kred.refund(id);
    }

    function testRevert_Refund_UnknownWager() public {
        vm.expectRevert(Kred.NotRefundable.selector);
        vm.prank(liz);
        kred.refund(999);
    }

    function testRevert_Refund_BeforeLock() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        vm.expectRevert(Kred.BeforeLock.selector);
        vm.prank(liz);
        kred.refund(id);
    }

    function testRevert_Refund_NotJoined() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        _toLock(id);
        kred.finalize(id);
        vm.expectRevert(Kred.NotJoined.selector);
        vm.prank(praise);
        kred.refund(id);
    }

    function testRevert_Refund_Twice() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        _toLock(id);
        vm.prank(liz);
        kred.refund(id);
        vm.expectRevert(Kred.AlreadyClaimed.selector);
        vm.prank(liz);
        kred.refund(id);
    }

    function test_SettleYes_SettlesAtLock() public {
        uint256 id = _matchedGroup();
        _toLock(id);

        vm.expectEmit(true, true, true, true, address(kred));
        emit Kred.Settled(id, TRIGGER_BLOCK, block.number);
        _settleYes(_ids(id));

        assertEq(_status(id), uint8(Kred.Status.Settled));
        assertEq(_winner(id), uint8(Kred.Side.Yes));
        assertEq(kred.activeCount(FEED_MARKET), 0);
    }

    function test_SettleYes_SettlesJustBeforeDeadline() public {
        uint256 id = _matchedGroup();
        vm.warp(kred.getWager(id).deadline - 1);
        _settleYes(_ids(id));
        assertEq(_winner(id), uint8(Kred.Side.Yes));
    }

    function test_SettleYes_SkipsBeforeLock() public {
        uint256 id = _matchedGroup();
        vm.warp(kred.getWager(id).lockTs - 1);
        _settleYes(_ids(id));
        assertEq(_status(id), uint8(Kred.Status.Open));
        assertEq(kred.activeCount(FEED_MARKET), 1);
    }

    function test_SettleYes_SkipsAtDeadline() public {
        uint256 id = _matchedGroup();
        _toDeadline(id);
        _settleYes(_ids(id));
        assertEq(_status(id), uint8(Kred.Status.Open));
    }

    function test_SettleYes_SkipsOneSided() public {
        uint256 id = _group(liz, Kred.Side.Yes, STAKE);
        _toLock(id);
        _settleYes(_ids(id));
        assertEq(_status(id), uint8(Kred.Status.Open));
    }

    function test_SettleYes_SkipsUnknownAndClosed() public {
        uint256 id = _matchedGroup();
        _toDeadline(id);
        kred.finalize(id);
        uint256[] memory ids = new uint256[](2);
        ids[0] = id;
        ids[1] = 999;
        _settleYes(ids);
        assertEq(_winner(id), uint8(Kred.Side.No));
    }

    function test_SettleYes_MixedBatch() public {
        uint256 a = _matchedGroup();
        uint256 oneSided = _group(yaz, Kred.Side.Yes, STAKE);
        uint256 b = _matchedGroup();
        _toLock(a);

        uint256[] memory ids = new uint256[](4);
        ids[0] = a;
        ids[1] = oneSided;
        ids[2] = 999;
        ids[3] = b;
        _settleYes(ids);

        assertEq(_winner(a), uint8(Kred.Side.Yes));
        assertEq(_winner(b), uint8(Kred.Side.Yes));
        assertEq(_status(oneSided), uint8(Kred.Status.Open));
        assertEq(kred.activeCount(FEED_MARKET), 1);
    }

    function test_SettleYes_DuplicateIdSettlesOnce() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        uint256[] memory ids = new uint256[](2);
        ids[0] = id;
        ids[1] = id;
        _settleYes(ids);
        assertEq(kred.activeCount(FEED_MARKET), 0);
    }

    function test_SettleYes_EmptyBatchIsNoOp() public {
        _settleYes(new uint256[](0));
    }

    function test_SettleYes_ClosesWager() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        _settleYes(_ids(id));
        vm.expectRevert(Kred.NotOpen.selector);
        kred.finalize(id);
    }

    function testRevert_SettleYes_NotProxy() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, liz, address(proxy)));
        vm.prank(liz);
        kred.settleYes(reactive, _ids(id), TRIGGER_BLOCK);
    }

    function testRevert_SettleYes_WrongReactive() public {
        uint256 id = _matchedGroup();
        _toLock(id);
        address impostor = makeAddr("impostor");
        vm.expectRevert(abi.encodeWithSelector(AbstractCallback.CallbackNotAuthorized.selector, impostor, reactive));
        vm.prank(address(proxy));
        kred.settleYes(impostor, _ids(id), TRIGGER_BLOCK);
    }

    function testFuzz_Claim_PayoutsNeverExceedPot(uint128 a, uint128 c, uint128 b, uint128 d, bool yesWins) public {
        a = uint128(bound(a, MIN, 100_000e6));
        c = uint128(bound(c, MIN, 100_000e6));
        b = uint128(bound(b, MIN, 100_000e6));
        d = uint128(bound(d, MIN, 100_000e6));

        uint256 id = _group(liz, Kred.Side.Yes, a);
        _join(yaz, id, Kred.Side.Yes, c);
        _join(jude, id, Kred.Side.No, b);
        _join(praise, id, Kred.Side.No, d);
        uint256 pot = uint256(a) + c + b + d;

        uint256 paid;
        if (yesWins) {
            _toLock(id);
            _settleYes(_ids(id));
            vm.prank(liz);
            paid += kred.claim(id);
            vm.prank(yaz);
            paid += kred.claim(id);
        } else {
            _toDeadline(id);
            vm.prank(jude);
            paid += kred.claim(id);
            vm.prank(praise);
            paid += kred.claim(id);
        }

        assertLe(paid, pot);
        assertLt(pot - paid, 2);
        assertEq(usdc.balanceOf(address(kred)), pot - paid);
    }

    function testFuzz_CreateWager_StoresInputs(uint256 target, uint128 stake, bool above) public {
        target = bound(target, 1, type(uint256).max);
        stake = uint128(bound(stake, MIN, MINT));
        IKred.Direction dir = above ? IKred.Direction.Above : IKred.Direction.Below;

        vm.prank(liz);
        uint256 id = kred.createWager(
            FEED_MARKET, dir, Kred.Mode.Group, Kred.Duration.TenMinutes, target, Kred.Side.Yes, stake, address(0)
        );

        Kred.Wager memory w = kred.getWager(id);
        assertEq(w.target, target);
        assertEq(w.totalYes, stake);
        assertEq(uint8(w.direction), uint8(dir));
    }
}
