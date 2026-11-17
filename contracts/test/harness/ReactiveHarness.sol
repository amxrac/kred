// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test, Vm} from "forge-std/Test.sol";
import {IReactive} from "@reactive/src/interfaces/IReactive.sol";
import {MockSystem} from "./MockSystem.sol";

/// @notice Base for KredReactive.t.sol and Integration.t.sol. Simulates the parts of Reactive Network
/// KredReactive relies on: subscription filtering, react() delivery, cron ticks, and callback delivery
/// with the first-argument overwrite.
abstract contract ReactiveHarness is Test {
    address internal constant SYSTEM_ADDR = 0x8888888888888888888888888888888888888888;
    address internal constant CRON_SOURCE = 0x0000000000000000000000000000000000fffFfF;
    uint256 internal constant ORIGIN_CHAIN_ID = 84532;
    uint256 internal constant CRON10 = 0x04463f7c1651e6b9774d7f85c85bb94654e3c46ca79b0c16fb16d4183307b687;

    MockSystem internal sys;
    uint256 internal nextCallback;

    event CallbackExecuted(uint256 indexed index, address recipient, bool ok);

    function _setUpReactive() internal {
        vm.etch(SYSTEM_ADDR, address(new MockSystem()).code);
        sys = MockSystem(payable(SYSTEM_ADDR));
        vm.recordLogs();
    }

    /// Converts a captured log into Reactive's LogRecord.
    function _toRecord(Vm.Log memory l, uint256 chainId) internal view returns (IReactive.LogRecord memory r) {
        uint256 n = l.topics.length;
        r = IReactive.LogRecord({
            chainId: chainId,
            contractAddress: l.emitter,
            topic0: n > 0 ? uint256(l.topics[0]) : 0,
            topic1: n > 1 ? uint256(l.topics[1]) : 0,
            topic2: n > 2 ? uint256(l.topics[2]) : 0,
            topic3: n > 3 ? uint256(l.topics[3]) : 0,
            data: l.data,
            blockNumber: block.number,
            opCode: n,
            blockHash: 0,
            txHash: 0,
            logIndex: 0
        });
    }

    /// Delivers one record if `reactive` is subscribed to it (mirrors the network's filter).
    function _deliver(address reactive, IReactive.LogRecord memory r) internal returns (bool) {
        if (!sys.isSubscribed(reactive, r.chainId, r.contractAddress, r.topic0)) return false;
        vm.prank(SYSTEM_ADDR);
        IReactive(payable(reactive)).react(r);
        return true;
    }

    /// Relays every log captured since the last call (Kred, MockFeed, MockPair...) as origin-chain events.
    /// Unsubscribed logs (including the reactive contract's own events) are filtered out.
    function _relay(address reactive) internal returns (uint256 delivered) {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            if (_deliver(reactive, _toRecord(logs[i], ORIGIN_CHAIN_ID))) delivered++;
        }
    }

    /// One cron tick on the reactive chain. Delivered only while cron is subscribed.
    function _cron(address reactive, uint256 cronTopic) internal returns (bool) {
        IReactive.LogRecord memory r;
        r.chainId = block.chainid;
        r.contractAddress = CRON_SOURCE;
        r.topic0 = cronTopic;
        r.data = abi.encode(block.number);
        r.blockNumber = block.number;
        r.opCode = 1;
        return _deliver(reactive, r);
    }

    /// Executes all pending callback requests like the network would. Overwrites the first argument
    /// with the requesting contract's address, then calls the recipient from `callbackProxy` with the
    /// requested gas limit. A failing callback does not revert the test (real network: CallbackFailure).
    function _executeCallbacks(address callbackProxy) internal returns (uint256 executed) {
        uint256 total = sys.requestCount();
        for (; nextCallback < total; ++nextCallback) {
            MockSystem.Request memory q = sys.requestAt(nextCallback);
            bytes memory p = q.payload;
            require(p.length >= 36, "payload too short");
            bytes32 senderWord = bytes32(uint256(uint160(q.sender)));
            assembly {
                mstore(add(p, 36), senderWord)
            }
            vm.prank(callbackProxy);
            (bool ok,) = q.recipient.call{gas: q.gasLimit}(p);
            emit CallbackExecuted(nextCallback, q.recipient, ok);
            executed++;
        }
    }
}
