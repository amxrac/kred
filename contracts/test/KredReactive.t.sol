// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IReactive} from "@reactive/src/interfaces/IReactive.sol";
import {AbstractPayer} from "@reactive/src/base/AbstractPayer.sol";
import {ReactiveHarness} from "./harness/ReactiveHarness.sol";
import {KredReactive} from "../src/KredReactive.sol";
import {IKred} from "../src/interfaces/IKred.sol";
import {MockFeed} from "../src/mocks/MockFeed.sol";
import {MockSystem} from "./harness/MockSystem.sol";
import {MockPair} from "./mocks/MockPair.sol";

/// @notice LogRecords delivered through the harness (which mirrors the network's subscription filter).
contract KredReactiveTest is ReactiveHarness {
    KredReactive internal reactive;

    address internal kred = makeAddr("kred");
    address internal feed = makeAddr("feed");
    address internal pair = makeAddr("pair");

    uint32 internal constant FEED_M = 1;
    uint32 internal constant POOL_M = 2;
    uint256 internal constant HOLD = 60;
    uint256 internal constant RETRY = 120;
    uint64 internal constant GAS = 1_000_000;
    uint256 internal constant TARGET = 2100e18;
    uint256 internal constant CRON100 = 0xb49937fb8970e19fd46d48f7e3fb00d659deac0347f79cd7cb542f0fc1503c70;

    uint256 internal lockTs;
    uint256 internal deadline;

    function setUp() public {
        vm.warp(1_000_000);
        vm.roll(100);
        _setUpReactive();
        reactive = _deploy(feed, pair, true);
        reactive.setKred(kred);
        lockTs = block.timestamp + 100;
        deadline = lockTs + 1_000;
    }

    function _deploy(address feed_, address pair_, bool assetIsToken0) internal returns (KredReactive r) {
        KredReactive.MarketConfig[] memory cfg = new KredReactive.MarketConfig[](2);
        cfg[0] = KredReactive.MarketConfig(KredReactive.SourceKind.Feed, feed_, 8, false, 0, 0);
        cfg[1] = KredReactive.MarketConfig(KredReactive.SourceKind.Pool, pair_, 0, assetIsToken0, 18, 6);
        r = new KredReactive(ORIGIN_CHAIN_ID, cfg, HOLD, CRON10, RETRY, GAS);
    }

    function _rec(address emitter, uint256 t0, uint256 t1, uint256 t2, bytes memory data, uint256 nTopics)
        internal
        view
        returns (IReactive.LogRecord memory)
    {
        return IReactive.LogRecord({
            chainId: ORIGIN_CHAIN_ID,
            contractAddress: emitter,
            topic0: t0,
            topic1: t1,
            topic2: t2,
            topic3: 0,
            data: data,
            blockNumber: block.number,
            opCode: nTopics,
            blockHash: 0,
            txHash: 0,
            logIndex: 0
        });
    }

    function _send(IReactive.LogRecord memory r) internal {
        assertTrue(_deliver(address(reactive), r), "not subscribed");
    }

    function _created(uint256 id, uint32 m, IKred.Direction dir, uint256 target) internal {
        _send(
            _rec(
                kred,
                uint256(IKred.WagerCreated.selector),
                id,
                m,
                abi.encode(dir, target, uint40(lockTs), uint40(deadline)),
                3
            )
        );
    }

    function _above(uint256 id) internal {
        _created(id, FEED_M, IKred.Direction.Above, TARGET);
    }

    function _answer(int256 price) internal {
        _send(_rec(feed, reactive.ANSWER_UPDATED(), uint256(price), 1, abi.encode(block.timestamp), 3));
    }

    function _sync(uint112 r0, uint112 r1) internal {
        _send(_rec(pair, reactive.SYNC(), 0, 0, abi.encode(r0, r1), 1));
    }

    function _settled(uint256 id) internal {
        _send(_rec(kred, reactive.SETTLED(), id, 0, abi.encode(uint256(0), block.number), 2));
    }

    function _refundable(uint256 id) internal {
        _send(_rec(kred, reactive.MARKED_REFUNDABLE(), id, 0, "", 2));
    }

    function _tick() internal returns (bool) {
        return _cron(address(reactive), CRON10);
    }

    function _since(uint256 id) internal view returns (uint40 since) {
        (,,,, since,,,,) = reactive.watches(id);
    }

    function _attempts(uint256 id) internal view returns (uint8 attempts, bool exhausted) {
        (,,,,,, attempts, exhausted,) = reactive.watches(id);
    }

    function _lastPrice(uint32 m) internal view returns (uint256 price) {
        (,,,,,, price,) = reactive.markets(m);
    }

    function _settlePayload(uint256[] memory ids, uint256 triggerBlock) internal pure returns (bytes memory) {
        return abi.encodeCall(IKred.settleYes, (address(0), ids, triggerBlock));
    }

    function _ids(uint256 a) internal pure returns (uint256[] memory r) {
        r = new uint256[](1);
        r[0] = a;
    }

    function test_Constructor_StoresConfigAndSubscribes() public view {
        assertEq(reactive.deployer(), address(this));
        assertEq(reactive.originChainId(), ORIGIN_CHAIN_ID);
        assertEq(reactive.holdSeconds(), HOLD);
        assertEq(reactive.cronTopic(), CRON10);
        assertEq(reactive.retryAfter(), RETRY);
        assertEq(reactive.callbackGasLimit(), GAS);
        assertEq(reactive.marketCount(), 2);

        assertTrue(sys.isSubscribed(address(reactive), ORIGIN_CHAIN_ID, feed, reactive.ANSWER_UPDATED()));
        assertTrue(sys.isSubscribed(address(reactive), ORIGIN_CHAIN_ID, pair, reactive.SYNC()));
        assertFalse(reactive.cronActive());
        assertFalse(sys.isSubscribed(address(reactive), block.chainid, CRON_SOURCE, CRON10));
    }

    function test_Constructor_ComputesScales() public view {
        (KredReactive.SourceKind k, address src,, uint256 feedScale,,,,) = reactive.markets(FEED_M);
        assertEq(uint8(k), uint8(KredReactive.SourceKind.Feed));
        assertEq(src, feed);
        assertEq(feedScale, 1e10);

        (,, bool t0,, uint256 assetScale, uint256 quoteScale,,) = reactive.markets(POOL_M);
        assertTrue(t0);
        assertEq(assetScale, 1);
        assertEq(quoteScale, 1e12);
    }

    function testRevert_Constructor_NoMarkets() public {
        KredReactive.MarketConfig[] memory cfg = new KredReactive.MarketConfig[](0);
        vm.expectRevert(KredReactive.NoMarkets.selector);
        new KredReactive(ORIGIN_CHAIN_ID, cfg, HOLD, CRON10, RETRY, GAS);
    }

    function testRevert_Constructor_BadConfig() public {
        KredReactive.MarketConfig[] memory cfg = new KredReactive.MarketConfig[](1);
        cfg[0] = KredReactive.MarketConfig(KredReactive.SourceKind.Feed, feed, 8, false, 0, 0);

        vm.expectRevert(KredReactive.BadConfig.selector);
        new KredReactive(ORIGIN_CHAIN_ID, cfg, 0, CRON10, RETRY, GAS);
        vm.expectRevert(KredReactive.BadConfig.selector);
        new KredReactive(ORIGIN_CHAIN_ID, cfg, HOLD, 0, RETRY, GAS);
        vm.expectRevert(KredReactive.BadConfig.selector);
        new KredReactive(ORIGIN_CHAIN_ID, cfg, HOLD, CRON10, RETRY, 0);

        cfg[0].feedDecimals = 19;
        vm.expectRevert(KredReactive.BadConfig.selector);
        new KredReactive(ORIGIN_CHAIN_ID, cfg, HOLD, CRON10, RETRY, GAS);

        cfg[0] = KredReactive.MarketConfig(KredReactive.SourceKind.Pool, pair, 0, true, 19, 6);
        vm.expectRevert(KredReactive.BadConfig.selector);
        new KredReactive(ORIGIN_CHAIN_ID, cfg, HOLD, CRON10, RETRY, GAS);
    }

    function testRevert_Constructor_ZeroSource() public {
        KredReactive.MarketConfig[] memory cfg = new KredReactive.MarketConfig[](1);
        cfg[0] = KredReactive.MarketConfig(KredReactive.SourceKind.Feed, address(0), 8, false, 0, 0);
        vm.expectRevert(IKred.ZeroAddress.selector);
        new KredReactive(ORIGIN_CHAIN_ID, cfg, HOLD, CRON10, RETRY, GAS);
    }

    function test_SetKred_SubscribesToKredEvents() public view {
        assertEq(reactive.kred(), kred);
        assertTrue(sys.isSubscribed(address(reactive), ORIGIN_CHAIN_ID, kred, uint256(IKred.WagerCreated.selector)));
        assertTrue(sys.isSubscribed(address(reactive), ORIGIN_CHAIN_ID, kred, reactive.SETTLED()));
        assertTrue(sys.isSubscribed(address(reactive), ORIGIN_CHAIN_ID, kred, reactive.MARKED_REFUNDABLE()));
    }

    function testRevert_SetKred_NotDeployer() public {
        KredReactive r = _deploy(feed, pair, true);
        vm.expectRevert(KredReactive.NotDeployer.selector);
        vm.prank(makeAddr("attacker"));
        r.setKred(kred);
    }

    function testRevert_SetKred_Twice() public {
        vm.expectRevert(KredReactive.AlreadySet.selector);
        reactive.setKred(makeAddr("other"));
    }

    function testRevert_SetKred_Zero() public {
        KredReactive r = _deploy(feed, pair, true);
        vm.expectRevert(IKred.ZeroAddress.selector);
        r.setKred(address(0));
    }

    function test_CoverDebt_DoesNotRevert() public {
        reactive.coverDebt();
    }

    function testRevert_React_NotSystem() public {
        IReactive.LogRecord memory r = _rec(feed, reactive.ANSWER_UPDATED(), uint256(int256(2000e8)), 1, "", 3);
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), SYSTEM_ADDR));
        reactive.react(r);
    }

    function test_WagerCreated_TracksWatch() public {
        vm.expectEmit(true, true, true, true, address(reactive));
        emit KredReactive.Tracked(1, FEED_M);
        _above(1);

        (uint32 m, bool above, uint40 lt, uint40 dl, uint40 since, uint40 firedAt, uint8 att, bool ex, uint256 target) =
            reactive.watches(1);
        assertEq(m, FEED_M);
        assertTrue(above);
        assertEq(lt, lockTs);
        assertEq(dl, deadline);
        assertEq(since, 0);
        assertEq(firedAt, 0);
        assertEq(att, 0);
        assertFalse(ex);
        assertEq(target, TARGET);
        assertEq(reactive.activeCount(), 1);
        assertFalse(reactive.cronActive()); // no streak yet
    }

    function test_WagerCreated_BelowDirection() public {
        _created(1, FEED_M, IKred.Direction.Below, TARGET);
        (, bool above,,,,,,,) = reactive.watches(1);
        assertFalse(above);
    }

    function test_WagerCreated_IgnoresUnknownMarketAndDuplicates() public {
        _created(1, 0, IKred.Direction.Above, TARGET);
        _created(2, 3, IKred.Direction.Above, TARGET);
        assertEq(reactive.activeCount(), 0);

        _above(5);
        _created(5, POOL_M, IKred.Direction.Below, 1); // ignored duplicate id
        (uint32 m,,,,,,,,) = reactive.watches(5);
        assertEq(m, FEED_M);
        assertEq(reactive.activeCount(), 1);
    }

    function test_WagerCreated_AlreadyBeyondStartsStreak() public {
        _answer(2200e8);
        vm.expectEmit(true, true, true, true, address(reactive));
        emit KredReactive.Crossed(1, 2200e18);
        _above(1);
        assertEq(_since(1), block.timestamp);
        assertEq(reactive.streaks(), 1);
        assertTrue(reactive.cronActive());
    }

    function test_WagerCreated_NotBeyondNoStreak() public {
        _answer(2000e8);
        _above(1);
        assertEq(_since(1), 0);
        assertFalse(reactive.cronActive());
    }

    function test_Feed_ScalesTo18Decimals() public {
        vm.roll(555);
        _answer(2000e8);
        (,,,,,, uint256 price, uint256 lastBlock) = reactive.markets(FEED_M);
        assertEq(price, 2000e18);
        assertEq(lastBlock, 555);
    }

    function test_Feed_IgnoresNonPositive() public {
        _answer(2000e8);
        _answer(0);
        _answer(-1);
        assertEq(_lastPrice(FEED_M), 2000e18);
    }

    function test_Pool_PriceAssetIsToken0() public {
        _sync(100e18, 200_000e6); // 100 DEMO, 200,000 USDC
        assertEq(_lastPrice(POOL_M), 2000e18);
    }

    function test_Pool_PriceAssetIsToken1() public {
        KredReactive r = _deploy(feed, pair, false);
        IReactive.LogRecord memory rec = _rec(pair, r.SYNC(), 0, 0, abi.encode(uint112(200_000e6), uint112(100e18)), 1);
        assertTrue(_deliver(address(r), rec));
        (,,,,,, uint256 price,) = r.markets(POOL_M);
        assertEq(price, 2000e18);
    }

    function test_Pool_IgnoresZeroReserves() public {
        _sync(100e18, 200_000e6);
        _sync(0, 200_000e6);
        _sync(100e18, 0);
        assertEq(_lastPrice(POOL_M), 2000e18);
    }

    function test_Crossing_IsStrict() public {
        _above(1);
        _answer(2100e8); // equal to target
        assertEq(_since(1), 0);

        _created(2, FEED_M, IKred.Direction.Below, TARGET);
        assertEq(_since(2), 0);
    }

    function test_Crossing_StartsStreakAndCron() public {
        _above(1);
        vm.expectEmit(true, true, true, true, address(reactive));
        emit KredReactive.Crossed(1, 2101e18);
        _answer(2101e8);
        assertEq(_since(1), block.timestamp);
        assertEq(reactive.streaks(), 1);
        assertTrue(sys.isSubscribed(address(reactive), block.chainid, CRON_SOURCE, CRON10));
    }

    function test_Below_CrossesUnderTarget() public {
        _created(1, FEED_M, IKred.Direction.Below, TARGET);
        _answer(2099e8);
        assertGt(_since(1), 0);
    }

    function test_Reset_EndsStreakAndStopsCron() public {
        _above(1);
        _answer(2200e8);
        vm.warp(block.timestamp + 10);
        vm.expectEmit(true, true, true, true, address(reactive));
        emit KredReactive.Reset(1, 2000e18);
        _answer(2000e8);
        assertEq(_since(1), 0);
        assertEq(reactive.streaks(), 0);
        assertFalse(reactive.cronActive());
        assertFalse(sys.isSubscribed(address(reactive), block.chainid, CRON_SOURCE, CRON10));
    }

    function test_Reading_OnlyAffectsItsMarket() public {
        _created(1, POOL_M, IKred.Direction.Above, TARGET);
        _answer(9999e8); // feed reading must not touch a pool wager
        assertEq(_since(1), 0);
    }

    function test_Hold_FiresAfterHoldPostLock() public {
        _above(1);
        vm.warp(lockTs);
        vm.roll(200);
        _answer(2200e8);

        vm.warp(lockTs + HOLD - 1);
        _tick();
        assertEq(sys.requestCount(), 0);

        vm.warp(lockTs + HOLD);
        vm.expectEmit(true, true, true, true, address(reactive));
        emit KredReactive.Fired(1, FEED_M, 1, 200);
        _tick();

        assertEq(sys.requestCount(), 1);
        MockSystem.Request memory q = _req(0);
        assertEq(q.chainId, ORIGIN_CHAIN_ID);
        assertEq(q.recipient, kred);
        assertEq(q.gasLimit, GAS);
        assertEq(q.payload, _settlePayload(_ids(1), 200));
        (uint8 att,) = _attempts(1);
        assertEq(att, 1);
    }

    function test_Hold_CrossBeforeLockCountsFromLock() public {
        _above(1);
        _answer(2200e8); // crossed before lock
        vm.warp(lockTs + HOLD - 1);
        _tick();
        assertEq(sys.requestCount(), 0);

        vm.warp(lockTs + HOLD);
        _tick();
        assertEq(sys.requestCount(), 1);
    }

    function test_Hold_NeverFiresBeforeLock() public {
        _above(1);
        _answer(2200e8);
        vm.warp(lockTs - 1);
        _tick();
        assertEq(sys.requestCount(), 0);
    }

    function test_Hold_DipRestartsHold() public {
        _above(1);
        vm.warp(lockTs);
        _answer(2200e8);
        vm.warp(lockTs + 30);
        _answer(2000e8); // dip
        vm.warp(lockTs + 40);
        _answer(2200e8); // re-cross: hold restarts at lockTs + 40

        vm.warp(lockTs + 40 + HOLD - 1);
        _tick();
        assertEq(sys.requestCount(), 0);
        vm.warp(lockTs + 40 + HOLD);
        _tick();
        assertEq(sys.requestCount(), 1);
    }

    function test_Batch_OneCallbackPerMarket() public {
        _above(1);
        _above(2);
        _created(3, POOL_M, IKred.Direction.Above, TARGET);
        vm.warp(lockTs);
        vm.roll(300);
        _answer(2200e8);
        vm.roll(301);
        _sync(100e18, 300_000e6); // 3000 > 2100

        vm.warp(lockTs + HOLD);
        _tick();

        assertEq(sys.requestCount(), 2);
        uint256[] memory feedIds = new uint256[](2);
        feedIds[0] = 1;
        feedIds[1] = 2;
        assertEq(_req(0).payload, _settlePayload(feedIds, 300));
        assertEq(_req(1).payload, _settlePayload(_ids(3), 301));
    }

    function _fireOnce() internal {
        _above(1);
        vm.warp(lockTs);
        _answer(2200e8);
        vm.warp(lockTs + HOLD);
        _tick();
    }

    function test_Retry_OnlyAfterRetryAfter() public {
        _fireOnce();
        vm.warp(block.timestamp + RETRY - 1);
        _tick();
        assertEq(sys.requestCount(), 1);

        vm.warp(block.timestamp + 1);
        _tick();
        assertEq(sys.requestCount(), 2);
        (uint8 att, bool ex) = _attempts(1);
        assertEq(att, 2);
        assertTrue(ex);
    }

    function test_Exhaustion_StopsCronAndFiring() public {
        _fireOnce();
        vm.warp(block.timestamp + RETRY);
        _tick(); // second (final) attempt
        assertEq(reactive.streaks(), 0);
        assertFalse(reactive.cronActive());

        vm.warp(block.timestamp + RETRY);
        assertFalse(_tick()); // cron unsubscribed: not delivered
        assertEq(sys.requestCount(), 2);
    }

    function test_Exhaustion_ResetGivesFreshAttempts() public {
        _fireOnce();
        vm.warp(block.timestamp + RETRY);
        _tick(); // exhausted

        _answer(2000e8); // streak breaks: attempts reset
        (uint8 att, bool ex) = _attempts(1);
        assertEq(att, 0);
        assertFalse(ex);
        assertEq(reactive.streaks(), 0);

        _answer(2200e8); // re-cross
        vm.warp(block.timestamp + HOLD);
        _tick();
        assertEq(sys.requestCount(), 3);
    }

    function test_Settled_DropsAndStopsCron() public {
        _fireOnce();
        vm.expectEmit(true, true, true, true, address(reactive));
        emit KredReactive.Dropped(1, 1);
        _settled(1);
        assertEq(reactive.activeCount(), 0);
        assertEq(reactive.streaks(), 0);
        assertFalse(reactive.cronActive());
    }

    function test_MarkedRefundable_Drops() public {
        _above(1);
        _refundable(1);
        assertEq(reactive.activeCount(), 0);
    }

    function test_Settled_UnknownIdIsNoOp() public {
        _settled(42);
        assertEq(reactive.activeCount(), 0);
    }

    function test_Deadline_TickDropsWithoutFiring() public {
        _above(1);
        _answer(2200e8); // streak keeps cron on
        vm.warp(deadline);
        vm.expectEmit(true, true, true, true, address(reactive));
        emit KredReactive.Dropped(1, 2);
        _tick();
        assertEq(sys.requestCount(), 0);
        assertEq(reactive.activeCount(), 0);
        assertFalse(reactive.cronActive());
    }

    function test_Deadline_PriceEventDropsWhileCronPaused() public {
        _above(1); // never crosses: cron stays off
        vm.warp(deadline);
        _answer(2000e8);
        assertEq(reactive.activeCount(), 0);
    }

    function test_SwapAndPop_KeepsOtherWatches() public {
        _above(1);
        _above(2);
        _above(3);
        _settled(1);
        assertEq(reactive.activeCount(), 2);
        assertEq(reactive.activeIds(0), 3); // last moved into the freed slot
        assertEq(reactive.activeIds(1), 2);
    }

    function _direct(IReactive.LogRecord memory r) internal {
        vm.prank(SYSTEM_ADDR);
        reactive.react(r);
    }

    function test_Ignores_UnknownEmitter() public {
        _direct(_rec(makeAddr("random"), reactive.ANSWER_UPDATED(), uint256(int256(9999e8)), 1, "", 3));
        assertEq(_lastPrice(FEED_M), 0);
    }

    function test_Ignores_WrongChain() public {
        IReactive.LogRecord memory r = _rec(feed, reactive.ANSWER_UPDATED(), uint256(int256(2000e8)), 1, "", 3);
        r.chainId = 1;
        _direct(r);
        assertEq(_lastPrice(FEED_M), 0);
    }

    function test_Ignores_WrongTopicFromKnownSource() public {
        _direct(_rec(feed, reactive.SYNC(), 0, 0, abi.encode(uint112(1), uint112(1)), 1)); // Sync from the feed
        _direct(_rec(kred, uint256(keccak256("Other(uint256)")), 1, 0, "", 2));
        assertEq(_lastPrice(FEED_M), 0);
        assertEq(reactive.activeCount(), 0);
    }

    function test_Ignores_OtherCronInterval() public {
        _fireOnceSetupNoTick();
        IReactive.LogRecord memory r;
        r.chainId = block.chainid;
        r.contractAddress = CRON_SOURCE;
        r.topic0 = CRON100;
        _direct(r);
        assertEq(sys.requestCount(), 0);
    }

    function _fireOnceSetupNoTick() internal {
        _above(1);
        vm.warp(lockTs);
        _answer(2200e8);
        vm.warp(lockTs + HOLD);
    }

    function test_RealMocks_EventsDecode() public {
        MockFeed f = new MockFeed(8, "DEMO / USD", 0);
        MockPair p = new MockPair(makeAddr("demo"), makeAddr("usdc"));
        KredReactive r = _deploy(address(f), address(p), true);
        vm.getRecordedLogs(); // clear setup logs

        f.setPrice(2000e8);
        p.setReserves(100e18, 250_000e6);
        _relay(address(r));

        (,,,,,, uint256 feedPrice,) = r.markets(FEED_M);
        (,,,,,, uint256 poolPrice,) = r.markets(POOL_M);
        assertEq(feedPrice, 2000e18);
        assertEq(poolPrice, 2500e18);
    }

    function testFuzz_Feed_Scaling(int256 answer) public {
        answer = int256(bound(uint256(answer), 1, 1e30));
        _answer(answer);
        assertEq(_lastPrice(FEED_M), uint256(answer) * 1e10);
    }

    function testFuzz_Pool_Price(uint112 r0, uint112 r1) public {
        r0 = uint112(bound(r0, 1, type(uint112).max));
        r1 = uint112(bound(r1, 1, type(uint112).max));
        _sync(r0, r1);
        assertEq(_lastPrice(POOL_M), (uint256(r1) * 1e12 * 1e18) / uint256(r0));
    }

    function testFuzz_Hold_Boundary(uint256 wait) public {
        wait = bound(wait, 0, 10 * HOLD);
        _above(1);
        vm.warp(lockTs);
        _answer(2200e8);
        vm.warp(lockTs + wait);
        _tick();
        assertEq(sys.requestCount(), wait >= HOLD ? 1 : 0);
    }

    struct MockSystemRequestCheck {
        uint256 chainId;
        address recipient;
        uint64 gasLimit;
        bytes payload;
    }

    function _req(uint256 i) internal view returns (MockSystem.Request memory) {
        return sys.requestAt(i);
    }

    function _reqTuple(uint256 i) internal view returns (address, uint256, address, uint64, bytes memory) {
        MockSystem.Request memory q = sys.requestAt(i);

        return (q.sender, q.chainId, q.recipient, q.gasLimit, q.payload);
    }
}
