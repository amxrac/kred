// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IPayable} from "@reactive/src/interfaces/IPayable.sol";
import {Kred} from "../src/Kred.sol";

interface ICallbackProxy {
    function depositTo(address contract_) external payable;
    function debt(address contract_) external view returns (uint256);
}

contract DeployKred is Script {
    uint256 internal constant BASE_SEPOLIA_CHAIN_ID = 84532;
    string internal constant PATH = "deployments/testnet.json";

    address internal constant CALLBACK_PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;

    function run() external {
        require(block.chainid == BASE_SEPOLIA_CHAIN_ID, "wrong chain");
        require(CALLBACK_PROXY.code.length > 0, "no callback proxy at address");
        string memory json = vm.readFile(PATH);

        bool persist = vm.isContext(VmSafe.ForgeContext.ScriptBroadcast);
        if (persist) {
            require(!vm.keyExistsJson(json, ".kred") || vm.envOr("FORCE", false), "kred exists; set FORCE=true");
        }

        address reactive = vm.parseJsonAddress(json, ".reactive");
        address usdc = vm.parseJsonAddress(json, ".usdc");
        require(usdc.code.length > 0, "usdc not on this chain");
        Kred.Market[] memory markets = _readMarkets(json);

        uint256 fund = vm.envOr("FUND_KRED", uint256(0.05 ether));
        uint256 gasBuffer = vm.envOr("GAS_BUFFER", uint256(0.01 ether));

        vm.startBroadcast();

        (, address deployer,) = vm.readCallers();
        require(deployer.balance >= fund + gasBuffer, "deployer ETH < FUND_KRED + GAS_BUFFER");

        Kred kred = new Kred(IPayable(payable(CALLBACK_PROXY)), reactive, IERC20(usdc), markets);
        if (fund > 0) ICallbackProxy(CALLBACK_PROXY).depositTo{value: fund}(address(kred));
        vm.stopBroadcast();

        require(kred._CALLBACK_SENDER() == reactive, "callback sender mismatch");
        require(address(kred.usdc()) == usdc, "usdc mismatch");
        require(kred.marketCount() == markets.length, "market count mismatch");
        for (uint32 i; i < markets.length; ++i) {
            (, address source,) = kred.markets(i + 1);
            require(source == markets[i].source, "market source mismatch");
        }

        if (persist) {
            vm.writeJson(string.concat('"', vm.toString(address(kred)), '"'), PATH, ".kred");
        }

        console2.log("Kred", address(kred));
        console2.log("callback sender (KredReactive)", reactive);
        console2.log("deposited to proxy (wei)", fund);
    }

    function _readMarkets(string memory json) internal view returns (Kred.Market[] memory out) {
        uint256 n;
        while (vm.keyExistsJson(json, _key(n, ""))) ++n;
        require(n > 0, "no markets in json");

        out = new Kred.Market[](n);
        for (uint256 i; i < n; ++i) {
            uint256 kind = vm.parseJsonUint(json, _key(i, ".kind"));
            require(kind <= 1, "bad kind");
            out[i] = Kred.Market({
                sourceType: Kred.SourceType(kind),
                source: vm.parseJsonAddress(json, _key(i, ".source")),
                label: vm.parseJsonString(json, _key(i, ".label"))
            });
        }
    }

    function _key(uint256 i, string memory field) internal pure returns (string memory) {
        return string.concat(".markets[", vm.toString(i), "]", field);
    }
}
