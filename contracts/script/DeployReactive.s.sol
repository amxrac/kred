// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {KredReactive} from "../src/KredReactive.sol";

contract DeployReactive is Script {
    uint256 internal constant LASNA_CHAIN_ID = 5318007;
    string internal constant PATH = "deployments/testnet.json";

    uint256 internal constant HOLD_SECONDS = 60;
    uint256 internal constant CRON10_TOPIC = 0x04463f7c1651e6b9774d7f85c85bb94654e3c46ca79b0c16fb16d4183307b687;
    uint256 internal constant RETRY_AFTER = 120;
    uint64 internal constant CALLBACK_GAS_LIMIT = 1_000_000;

    function run() external {
        require(block.chainid == LASNA_CHAIN_ID, "wrong chain");
        string memory json = vm.readFile(PATH);

        bool persist = vm.isContext(VmSafe.ForgeContext.ScriptBroadcast);
        if (persist) {
            require(!vm.keyExistsJson(json, ".reactive") || vm.envOr("FORCE", false), "reactive exists; set FORCE=true");
        }

        uint256 originChainId = vm.parseJsonUint(json, ".baseChainId");
        KredReactive.MarketConfig[] memory markets = _readMarkets(json);

        uint256 fund = vm.envOr("FUND_REACT", uint256(5 ether));

        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();
        require(deployer.balance >= fund, "deployer lREACT too low");

        KredReactive reactive = new KredReactive{value: fund}(
            originChainId, markets, HOLD_SECONDS, CRON10_TOPIC, RETRY_AFTER, CALLBACK_GAS_LIMIT
        );
        vm.stopBroadcast();

        require(reactive.marketCount() == markets.length, "market count mismatch");
        for (uint32 i; i < markets.length; ++i) {
            (, address source,,,,,,) = reactive.markets(i + 1);
            require(source == markets[i].source, "market source mismatch");
        }

        if (persist) {
            vm.writeJson(string.concat('"', vm.toString(address(reactive)), '"'), PATH, ".reactive");
        }

        console2.log("KredReactive:", address(reactive));
        console2.log("funded (wei):", fund);
        console2.log("markets:", markets.length);
    }

    function _readMarkets(string memory json) internal view returns (KredReactive.MarketConfig[] memory out) {
        uint256 n;
        while (vm.keyExistsJson(json, _key(n, ""))) ++n;
        require(n > 0, "no markets in json");

        out = new KredReactive.MarketConfig[](n);
        for (uint256 i; i < n; ++i) {
            uint256 kind = vm.parseJsonUint(json, _key(i, ".kind"));
            require(kind <= 1, "bad kind");
            out[i] = KredReactive.MarketConfig({
                kind: KredReactive.SourceKind(kind),
                source: vm.parseJsonAddress(json, _key(i, ".source")),
                feedDecimals: uint8(vm.parseJsonUint(json, _key(i, ".feedDecimals"))),
                assetIsToken0: vm.parseJsonBool(json, _key(i, ".assetIsToken0")),
                assetDecimals: uint8(vm.parseJsonUint(json, _key(i, ".assetDecimals"))),
                quoteDecimals: uint8(vm.parseJsonUint(json, _key(i, ".quoteDecimals")))
            });
        }
    }

    function _key(uint256 i, string memory field) internal pure returns (string memory) {
        return string.concat(".markets[", vm.toString(i), "]", field);
    }
}
