// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IPayable} from "@reactive/src/interfaces/IPayable.sol";
import {ReactiveHarness} from "./harness/ReactiveHarness.sol";
import {MockSystem} from "./harness/MockSystem.sol";
import {Kred} from "../src/Kred.sol";
import {KredReactive} from "../src/KredReactive.sol";
import {IKred} from "../src/interfaces/IKred.sol";
import {MockToken} from "../src/mocks/MockToken.sol";
import {MockFeed} from "../src/mocks/MockFeed.sol";
import {MockPair} from "./mocks/MockPair.sol";

/// @notice Full loop: Kred + mocks emit events -> harness relays to KredReactive -> cron -> callback
/// request -> harness delivers settleYes to Kred via the proxy -> Kred events flow back.
contract IntegrationTest is ReactiveHarness {
    MockToken internal usdc;
    MockFeed internal feed;
    MockPair internal pair;
    MockSystem internal proxy;
    KredReactive internal reactive;
    Kred internal kred;

    address internal liz = makeAddr("liz");
    address internal yaz = makeAddr("yaz");

    uint32 internal constant FEED_M = 1;
    uint32 internal constant POOL_M = 2;
    uint256 internal constant HOLD = 60;
    uint256 internal constant RETRY = 120;
    uint64 internal constant GAS = 1_000_000;
    uint256 internal constant TARGET = 2100e18;
    uint128 internal constant STAKE = 100e6;

    function setUp() public {
        vm.warp(1_000_000);
        _setUpReactive();

        usdc = new MockToken("Mock USDC", "USDC", 6);
        feed = new MockFeed(8, "DEMO / USD", 0); // no initial price event
        pair = new MockPair(makeAddr("demo"), address(usdc));
        proxy = new MockSystem();

        KredReactive.MarketConfig[] memory cfg = new KredReactive.MarketConfig[](2);
        cfg[0] = KredReactive.MarketConfig(KredReactive.SourceKind.Feed, address(feed), 8, false, 0, 0);
        cfg[1] = KredReactive.MarketConfig(KredReactive.SourceKind.Pool, address(pair), 0, true, 18, 6);
        reactive = new KredReactive(ORIGIN_CHAIN_ID, cfg, HOLD, CRON10, RETRY, GAS);

        Kred.Market[] memory mk = new Kred.Market[](2);
        mk[0] = Kred.Market(Kred.SourceType.Feed, address(feed), "DEMO / USD feed");
        mk[1] = Kred.Market(Kred.SourceType.Pool, address(pair), "DEMO / USDC pool");
        kred = new Kred(IPayable(payable(address(proxy))), address(reactive), IERC20(address(usdc)), mk);

        reactive.setKred(address(kred));

        address[2] memory users = [liz, yaz];
        for (uint256 i; i < users.length; ++i) {
            usdc.mint(users[i], 100_000e6);
            vm.prank(users[i]);
            usdc.approve(address(kred), type(uint256).max);
        }

        vm.getRecordedLogs(); // discard setup logs (the reactive contract is not watching yet)
    }

    function _create(address creator, uint32 market, Kred.Side side) internal returns (uint256 id) {
        vm.prank(creator);
        id = kred.createWager(
            market, IKred.Direction.Above, Kred.Mode.Group, Kred.Duration.TenMinutes, TARGET, side, STAKE, address(0)
        );
    }

    function _matched(uint32 market) internal returns (uint256 id) {
        id = _create(liz, market, Kred.Side.Yes);
        vm.prank(yaz);
        kred.join(id, Kred.Side.No, STAKE);
    }

    function _sync() internal {
        _relay(address(reactive));
    }

    function _tick() internal returns (bool) {
        return _cron(address(reactive), CRON10);
    }

    function _deliverCallbacks() internal returns (uint256) {
        return _executeCallbacks(address(proxy));
    }

    function _lockTs(uint256 id) internal view returns (uint256) {
        return kred.getWager(id).lockTs;
    }

    function _deadline(uint256 id) internal view returns (uint256) {
        return kred.getWager(id).deadline;
    }

    function _assertSettled(uint256 id, Kred.Side winner) internal view {
        Kred.Wager memory w = kred.getWager(id);
        assertEq(uint8(w.status), uint8(Kred.Status.Settled));
        assertEq(uint8(w.winner), uint8(winner));
    }

    function test_Feed_HoldSettlesYes_AndWinnerClaims() public {
        uint256 id = _matched(FEED_M);
        _sync();
        assertEq(reactive.activeCount(), 1);

        vm.warp(_lockTs(id));
        feed.setPrice(2200e8);
        _sync();
        assertTrue(reactive.cronActive());

        vm.warp(_lockTs(id) + HOLD);
        assertTrue(_tick());
        assertEq(sys.requestCount(), 1);

        assertEq(_deliverCallbacks(), 1);
        _assertSettled(id, Kred.Side.Yes);

        _sync(); // Settled -> dropped, cron stops
        assertEq(reactive.activeCount(), 0);
        assertFalse(reactive.cronActive());

        vm.prank(liz);
        assertEq(kred.claim(id), 2 * STAKE);
    }

    function test_Pool_HoldSettlesYes() public {
        uint256 id = _matched(POOL_M);
        _sync();

        vm.warp(_lockTs(id));
        pair.setReserves(100e18, 250_000e6); // 2500 per DEMO > 2100
        _sync();

        vm.warp(_lockTs(id) + HOLD);
        _tick();
        _deliverCallbacks();
        _assertSettled(id, Kred.Side.Yes);
    }

    function test_DipResets_ThenHoldSettlesOnce() public {
        uint256 id = _matched(FEED_M);
        _sync();

        vm.warp(_lockTs(id));
        feed.setPrice(2200e8);
        _sync();
        vm.warp(block.timestamp + 30);
        feed.setPrice(2000e8); // dip: streak resets, cron stops
        _sync();
        assertFalse(reactive.cronActive());

        vm.warp(block.timestamp + 10);
        feed.setPrice(2300e8); // re-cross
        _sync();
        vm.warp(block.timestamp + HOLD - 1);
        _tick();
        assertEq(sys.requestCount(), 0);

        vm.warp(block.timestamp + 1);
        _tick();
        assertEq(sys.requestCount(), 1);
        _deliverCallbacks();
        _assertSettled(id, Kred.Side.Yes);
    }

    function test_TwoMarkets_SettleInOneTick() public {
        uint256 a = _matched(FEED_M);
        uint256 b = _matched(POOL_M);
        _sync();

        vm.warp(_lockTs(a));
        feed.setPrice(2200e8);
        pair.setReserves(100e18, 300_000e6);
        _sync();

        vm.warp(_lockTs(a) + HOLD);
        _tick();
        assertEq(sys.requestCount(), 2); // one callback per market
        _deliverCallbacks();
        _assertSettled(a, Kred.Side.Yes);
        _assertSettled(b, Kred.Side.Yes);
    }

    function test_NoCrossing_NoWinsAtDeadline() public {
        uint256 id = _matched(FEED_M);
        _sync();

        vm.warp(_lockTs(id));
        feed.setPrice(2000e8); // never beyond target
        _sync();
        assertFalse(reactive.cronActive());

        vm.warp(_deadline(id));
        vm.prank(yaz);
        assertEq(kred.claim(id), 2 * STAKE); // auto-finalizes(no wins)
        _assertSettled(id, Kred.Side.No);

        _sync();
        assertEq(reactive.activeCount(), 0);
        assertEq(sys.requestCount(), 0);
    }

    function test_CallbackLandsAfterDeadline_NoWins() public {
        uint256 id = _matched(FEED_M);
        _sync();

        uint256 crossAt = _deadline(id) - HOLD - 5;
        vm.warp(crossAt);
        feed.setPrice(2200e8);
        _sync();
        vm.warp(crossAt + HOLD); // 5s before deadline
        _tick();
        assertEq(sys.requestCount(), 1);

        vm.warp(_deadline(id)); // callback delayed past the deadline
        _deliverCallbacks(); // Kred skips it
        assertEq(uint8(kred.getWager(id).status), uint8(Kred.Status.Open));

        _tick(); // reactive prunes the expired wager, cron stops
        assertEq(reactive.activeCount(), 0);
        assertFalse(reactive.cronActive());

        vm.prank(yaz);
        kred.claim(id);
        _assertSettled(id, Kred.Side.No);
    }

    /// Known limitation: one-sided wagers cost up to 2 skipped callbacks per streak.
    function test_OneSided_TwoWastedCallbacks_ThenRefund() public {
        uint256 id = _create(liz, FEED_M, Kred.Side.Yes);
        _sync();

        vm.warp(_lockTs(id));
        feed.setPrice(2200e8);
        _sync();

        vm.warp(_lockTs(id) + HOLD);
        _tick();
        _deliverCallbacks(); // skipped by Kred (empty No side)
        assertEq(uint8(kred.getWager(id).status), uint8(Kred.Status.Open));

        vm.warp(block.timestamp + RETRY);
        _tick();
        _deliverCallbacks(); // retry, skipped again: exhausted
        assertEq(sys.requestCount(), 2);
        assertFalse(reactive.cronActive());

        vm.prank(liz);
        assertEq(kred.refund(id), STAKE); // MarkedRefundable
        _sync();
        assertEq(reactive.activeCount(), 0);
    }

    function test_Gas_SettleYesFullMarket() public {
        uint16 max = kred.MAX_ACTIVE_PER_MARKET();
        uint256[] memory ids = new uint256[](max);
        for (uint256 i; i < max; ++i) {
            ids[i] = _matched(FEED_M);
        }
        vm.warp(_lockTs(ids[0]));

        vm.prank(address(proxy));
        uint256 before = gasleft();
        kred.settleYes(address(reactive), ids, 1);
        uint256 used = before - gasleft();

        emit log_named_uint("settleYes gas for full market", used);
        assertLt(used, GAS);
        for (uint256 i; i < max; ++i) {
            _assertSettled(ids[i], Kred.Side.Yes);
        }
    }
}
