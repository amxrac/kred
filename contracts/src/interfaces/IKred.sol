// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

interface IKred {
    enum Direction {
        Above,
        Below
    }

    event WagerCreated(
        uint256 indexed wagerId,
        uint32 indexed marketId,
        Direction direction,
        uint256 target,
        uint40 lockTs,
        uint40 deadline
    );

    /// Address cannot be zero.
    error ZeroAddress();

    function settleYes(address reactive, uint256[] calldata wagerIds, uint256 triggerBlock) external;
}
