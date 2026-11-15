// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import {IKred} from "../interfaces/IKred.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract MockPool {
    using SafeERC20 for IERC20;

    IERC20 public immutable token0;
    IERC20 public immutable token1;

    uint256 private immutable scale0;
    uint256 private immutable scale1;

    uint112 public reserve0;
    uint112 public reserve1;

    event PriceChange(uint256 indexed price, uint256 reserve0, uint256 reserve1, uint256 timestamp);

    /// Both tokens must be different.
    error SameToken();

    /// Decimals too high.
    error DecimalsTooHigh();

    /// Amount must be greater than zero.
    error ZeroAmount();

    /// No Liquidity.
    error NoLiquidity();

    /// Insufficient Output.
    error InsufficientOutput();

    /// Slippagel.
    error Slippage();

    /// Overflow.
    error Overflow();

    constructor(IERC20 t0, IERC20 t1) {
        require(address(t0) != address(0) && address(t1) != address(0), IKred.ZeroAddress());
        require(address(t0) != address(t1), SameToken());

        uint8 d0 = IERC20Metadata(address(t0)).decimals();
        uint8 d1 = IERC20Metadata(address(t1)).decimals();
        require(d0 <= 18 && d1 <= 18, DecimalsTooHigh());

        token0 = t0;
        token1 = t1;
        scale0 = 10 ** (18 - d0);
        scale1 = 10 ** (18 - d1);
    }

    function price() public view returns (uint256) {
        if (reserve0 == 0) return 0;
        return (uint256(reserve1) * scale1 * 1e18) / (uint256(reserve0) * scale0);
    }

    function addLiquidity(uint256 a0, uint256 a1) external {
        require(a0 > 0 && a1 > 0, ZeroAmount());
        token0.transferFrom(msg.sender, address(this), a0);
        token1.transferFrom(msg.sender, address(this), a1);
        _sync();
    }

    function getAmountOut(uint256 amountIn, bool zeroForOne) public view returns (uint256) {
        require(reserve0 > 0 && reserve1 > 0, NoLiquidity());
        require(amountIn > 0, ZeroAmount());
        uint256 reserveIn;
        uint256 reserveOut;

        if (zeroForOne) {
            reserveIn = uint256(reserve0);
            reserveOut = uint256(reserve1);
        } else {
            reserveIn = uint256(reserve1);
            reserveOut = uint256(reserve0);
        }

        uint256 inFee = amountIn * 997;
        return inFee * reserveOut / (reserveIn * 1000 + inFee);
    }

    function swap(uint256 amountIn, bool zeroForOne, uint256 minOut, address to) external returns (uint256 out) {
        out = getAmountOut(amountIn, zeroForOne);
        require(out > 0, InsufficientOutput());
        require(out >= minOut, Slippage());
        if (zeroForOne) {
            token0.safeTransferFrom(msg.sender, address(this), amountIn);
            token1.safeTransfer(to, out);
        } else {
            token1.safeTransferFrom(msg.sender, address(this), amountIn);
            token0.safeTransfer(to, out);
        }
        _sync();
    }

    function _sync() internal {
        uint256 b0 = token0.balanceOf(address(this));
        uint256 b1 = token1.balanceOf(address(this));
        require(b0 <= type(uint112).max && b1 <= type(uint112).max, Overflow());

        reserve0 = uint112(b0);
        reserve1 = uint112(b0);
        emit PriceChange(price(), b0, b0, block.timestamp);
    }
}
