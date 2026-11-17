// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ISystemContract} from "@reactive/src/interfaces/ISystemContract.sol";

/// @notice Stand-in for Reactive's system contract, and for Kred's callback proxy
/// (deployed normally). Records subscriptions and callback requests with no billing (debt is always 0).
contract MockSystem {
    struct Request {
        address sender;
        uint256 chainId;
        address recipient;
        uint64 gasLimit;
        bytes payload;
    }

    mapping(bytes32 => bool) internal subs;
    Request[] internal requests;

    function subscribe(uint256 chainId, address c, uint256 t0, uint256, uint256, uint256) external {
        subs[_key(msg.sender, chainId, c, t0)] = true;
    }

    function unsubscribe(uint256 chainId, address c, uint256 t0, uint256, uint256, uint256) external {
        subs[_key(msg.sender, chainId, c, t0)] = false;
    }

    function requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0 memory cfg) external {
        requests.push(Request(msg.sender, cfg.chainId, cfg.recipient, cfg.gasLimit, cfg.payload));
    }

    /// Used by AbstractPayer (coverDebt). No billing in tests.
    function debt(address) external pure returns (uint256) {
        return 0;
    }

    receive() external payable {}

    function isSubscribed(address subscriber, uint256 chainId, address c, uint256 t0) external view returns (bool) {
        return subs[_key(subscriber, chainId, c, t0)];
    }

    function requestCount() external view returns (uint256) {
        return requests.length;
    }

    function requestAt(uint256 i) external view returns (Request memory) {
        return requests[i];
    }

    function _key(address s, uint256 chainId, address c, uint256 t0) internal pure returns (bytes32) {
        return keccak256(abi.encode(s, chainId, c, t0));
    }
}
