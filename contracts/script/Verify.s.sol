// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {Kred} from "../src/Kred.sol";
import {KredReactive} from "../src/KredReactive.sol";

interface IFeeAccount {
    function reserves(address contract_) external view returns (uint256);
    function debt(address contract_) external view returns (uint256);
}

interface IPair {
    function token0() external view returns (address);
}

contract Verify is Script {
    string internal constant PATH = "deployments/testnet.json";

    uint256 internal constant BASE_SEPOLIA_CHAIN_ID = 84532;
    uint256 internal constant LASNA = 5318007;
    address internal constant SYSTEM = 0x8888888888888888888888888888888888888888;
    address internal constant CALLBACK_PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;

    uint256 internal constant HOLD_SECONDS = 60;
    uint256 internal constant CRON10_TOPIC = 0x04463f7c1651e6b9774d7f85c85bb94654e3c46ca79b0c16fb16d4183307b687;
    uint256 internal constant RETRY_AFTER = 120;
    uint64 internal constant CALLBACK_GAS_LIMIT = 1_000_000;

    uint256 internal failures;

    function run() external {
        string memory json = vm.readFile(PATH);
        address reactiveAddr = vm.parseJsonAddress(json, ".reactive");
        address kredAddr = vm.parseJsonAddress(json, ".kred");
        address demo = vm.parseJsonAddress(json, ".demo");
        address usdc = vm.parseJsonAddress(json, ".usdc");

        uint256 n;
        while (vm.keyExistsJson(json, _key(n, ""))) ++n;
        address[] memory sources = new address[](n);
        for (uint256 i; i < n; ++i) {
            sources[i] = vm.parseJsonAddress(json, _key(i, ".source"));
        }

        vm.createSelectFork("lasna");
        console2.log("== Lasna ==");
        _check(block.chainid == LASNA, "lasna chain id");
        KredReactive reactive = KredReactive(payable(reactiveAddr));
        _check(reactiveAddr.code.length > 0, "KredReactive has code");
        _check(reactive.kred() == kredAddr, "KredReactive.kred() == Kred (setKred done)");
        _check(reactive.originChainId() == BASE_SEPOLIA_CHAIN_ID, "originChainId == 84532");
        _check(reactive.holdSeconds() == HOLD_SECONDS, "holdSeconds");
        _check(reactive.cronTopic() == CRON10_TOPIC, "cronTopic == Cron10");
        _check(reactive.retryAfter() == RETRY_AFTER, "retryAfter");
        _check(reactive.callbackGasLimit() == CALLBACK_GAS_LIMIT, "callbackGasLimit");
        _check(reactive.marketCount() == n, "KredReactive market count == json");

        bool[] memory reactiveToken0 = new bool[](n);
        for (uint32 i; i < n; ++i) {
            (, address src, bool t0,,,,,) = reactive.markets(i + 1);
            reactiveToken0[i] = t0;
            _check(src == sources[i], string.concat("KredReactive market ", vm.toString(i + 1), " source == json"));
        }

        uint256 reactiveBal = reactiveAddr.balance;
        uint256 reactiveRes = IFeeAccount(SYSTEM).reserves(reactiveAddr);
        uint256 reactiveDebt = IFeeAccount(SYSTEM).debt(reactiveAddr);
        console2.log("KredReactive lREACT balance (wei)", reactiveBal);
        console2.log("KredReactive reserves (wei)", reactiveRes);
        console2.log("KredReactive debt (wei)", reactiveDebt);
        _check(reactiveDebt == 0, "KredReactive has no debt");
        _check(reactiveBal + reactiveRes > 0, "KredReactive balance + reserves > 0");

        vm.createSelectFork("base_sepolia");
        console2.log("== Base Sepolia ==");
        _check(block.chainid == BASE_SEPOLIA_CHAIN_ID, "base sepolia chain id");
        Kred kred = Kred(payable(kredAddr));
        _check(kredAddr.code.length > 0, "Kred has code");
        _check(kred._CALLBACK_SENDER() == reactiveAddr, "Kred callback sender == KredReactive");
        _check(address(kred._SERVICE_PROVIDER()) == CALLBACK_PROXY, "Kred callback proxy");
        _check(address(kred.usdc()) == usdc, "Kred.usdc == json");
        _check(kred.marketCount() == n, "Kred market count == json");

        for (uint32 i; i < n; ++i) {
            (Kred.SourceType st, address src,) = kred.markets(i + 1);
            string memory id = vm.toString(i + 1);
            _check(src == sources[i], string.concat("Kred market ", id, " source == json (== KredReactive)"));
            _check(src.code.length > 0, string.concat("market ", id, " source has code"));
            if (st == Kred.SourceType.Pool) {
                bool t0 = IPair(src).token0() == demo;
                _check(t0 == reactiveToken0[i], string.concat("market ", id, " assetIsToken0 matches pair.token0()"));
            }
        }

        uint256 kredBal = kredAddr.balance;
        uint256 kredRes = IFeeAccount(CALLBACK_PROXY).reserves(kredAddr);
        uint256 kredDebt = IFeeAccount(CALLBACK_PROXY).debt(kredAddr);
        console2.log("Kred ETH balance (wei)", kredBal);
        console2.log("Kred callback reserves (wei)", kredRes);
        console2.log("Kred callback debt (wei)", kredDebt);
        _check(kredDebt == 0, "Kred has no callback debt");
        _check(kredBal + kredRes > 0, "Kred balance + reserves > 0");

        console2.log("failures", failures);
        require(failures == 0, "verification failed");
    }

    function _check(bool ok, string memory what) internal {
        if (ok) {
            console2.log("[ok]  ", what);
        } else {
            ++failures;
            console2.log("[FAIL]", what);
        }
    }

    function _key(uint256 i, string memory field) internal pure returns (string memory) {
        return string.concat(".markets[", vm.toString(i), "]", field);
    }
}
