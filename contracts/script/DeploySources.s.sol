// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {MockToken} from "../src/mocks/MockToken.sol";
import {MockFeed} from "../src/mocks/MockFeed.sol";

interface IUniswapV2Router02 {
    function factory() external view returns (address);

    function addLiquidity(
        address tokenA,
        address tokenB,
        uint256 amountDesired,
        uint256 amountBDesired,
        uint256 amountAMin,
        uint256 amountBMin,
        address to,
        uint256 deadline
    ) external returns (uint256 amountA, uint256 amountB, uint256 liquidity);
}

interface IUniswapV2Factory {
    function getPair(address tokenA, address tokenB) external view returns (address);
}

interface IUniswapV2Pair {
    function token0() external view returns (address);
}

contract DeploySources is Script {
    uint256 internal constant BASE_SEPOLIA_CHAIN_ID = 84532;

    address internal constant ROUTER = 0x1689E7B1F10000AE47eBfE339a4f69dECd19F602;
    address internal constant FACTORY = 0x7Ae58f10f7849cA6F5fB71b7f45CB416c9204b1e;

    string internal constant DIR = "deployments";
    string internal constant PATH = "deployments/testnet.json";

    function run() external {
        require(block.chainid == BASE_SEPOLIA_CHAIN_ID, "wrong chain");
        bool persist = vm.isContext(VmSafe.ForgeContext.ScriptBroadcast);

        if (persist) {
            require(!vm.exists(PATH) || vm.envOr("FORCE", false), "testnet.json exists. set FORCE=true to overwrite");
        }

        uint256 seedDemo = vm.envOr("SEED_DEMO", uint256(1_000e18));
        uint256 seedUsdc = vm.envOr("SEED_USDC", uint256(2_000_000e6));
        uint256 extraUsdc = vm.envOr("EXTRA_USDC", uint256(1_000_000e6));
        uint256 extraDemo = vm.envOr("EXTRA_DEMO", uint256(1_000e18));

        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();

        MockToken usdc = new MockToken("Mock USDC", "USDC", 6);
        MockToken demo = new MockToken("Demo Token", "DEMO", 18);

        MockFeed feed = new MockFeed(8, "DEMO / USD", 0);

        usdc.mint(deployer, seedUsdc + extraUsdc);
        demo.mint(deployer, seedDemo + extraDemo);
        usdc.approve(ROUTER, seedUsdc);
        demo.approve(ROUTER, seedDemo);

        IUniswapV2Router02(ROUTER)
            .addLiquidity(
                address(demo),
                address(usdc),
                seedDemo,
                seedUsdc,
                seedDemo,
                seedUsdc,
                deployer,
                block.timestamp + 15 minutes
            );
        vm.stopBroadcast();

        address pair = IUniswapV2Factory(FACTORY).getPair(address(demo), address(usdc));
        require(pair != address(0), "pair not created");

        bool assetIsToken0 = IUniswapV2Pair(pair).token0() == address(demo);

        if (persist) _write(address(usdc), address(demo), address(feed), pair, assetIsToken0);

        console2.log("USDC: ", address(usdc));
        console2.log("DEMO: ", address(demo));
        console2.log("Feed: ", address(feed));
        console2.log("Pair: ", pair);
        console2.log("assetIsToken0:", assetIsToken0);
    }

    function _write(address usdc, address demo, address feed, address pair, bool assetIsToken0) internal {
        string memory markets = string.concat(
            "[",
            _market(0, feed, 8, false, 0, 0, "DEMO / USD feed"),
            ",",
            _market(1, pair, 0, assetIsToken0, 18, 6, "DEMO / USDC pool"),
            "]"
        );

        string memory json = string.concat(
            "{",
            '"baseChainId":',
            vm.toString(BASE_SEPOLIA_CHAIN_ID),
            ",",
            '"router":"',
            vm.toString(ROUTER),
            '",',
            '"factory":"',
            vm.toString(FACTORY),
            '",',
            '"usdc":"',
            vm.toString(usdc),
            '",',
            '"demo":"',
            vm.toString(demo),
            '",',
            '"feed":"',
            vm.toString(feed),
            '",',
            '"pair":"',
            vm.toString(pair),
            '",',
            '"markets":',
            markets,
            "}"
        );
        vm.createDir(DIR, true);
        vm.writeJson(json, PATH);
    }

    function _market(
        uint8 kind,
        address source,
        uint8 feedDecimals,
        bool assetIsToken0,
        uint8 assetDecimals,
        uint8 quoteDecimals,
        string memory label
    ) internal pure returns (string memory) {
        return string.concat(
            "{",
            '"kind":',
            vm.toString(uint256(kind)),
            ",",
            '"source":"',
            vm.toString(source),
            '",',
            '"feedDecimals":',
            vm.toString(uint256(feedDecimals)),
            ",",
            '"assetIsToken0":',
            vm.toString(assetIsToken0),
            ",",
            '"assetDecimals":',
            vm.toString(uint256(assetDecimals)),
            ",",
            '"quoteDecimals":',
            vm.toString(uint256(quoteDecimals)),
            ",",
            '"label":"',
            label,
            '"',
            "}"
        );
    }
}
