// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import {IKred} from "./interfaces/IKred.sol";

contract Kred is IKred {
    enum Status {
        None,
        Open,
        Settled,
        Cancelled,
        Refundable
    }

    enum Mode {
        OneVOne,
        Group
    }

    enum Duration {
        OneDay,
        ThreeDays,
        SevenDays
    }

    enum Side {
        None,
        Yes,
        No
    }

    enum SourceType {
        Feed,
        Pool
    }

    struct Wager {
        address creator;
        uint32 marketId;
        IKred.Direction direction;
        Side winner;
        Mode mode;
        Duration duration;
        Status status;
        address invitee;
        uint40 lockTs;
        uint40 deadline;
        uint16 playerCount;
        uint256 target;
        uint128 totalYes;
        uint128 totalNo;
    }

    struct Player {
        Side side;
        bool claimed;
        uint32 joinOrder;
        uint128 stake;
    }

    mapping(uint256 => Wager) public wagers;
    mapping(uint256 => mapping(address => Player)) public players;

    event Joined(uint256 indexed wagerId, address indexed player, Side side, uint256 stake);
    event StakeIncreased(uint256 indexed wagerId, address indexed player, uint256 amount);
    event Settled(uint256 indexed wagerId, uint256 triggerBlock, uint256 settleBlock);
    event Claimed(uint256 indexed wagerId, address indexed player, uint256 amount);
    event Refunded(uint256 indexed wagerId, address indexed player, uint256 amount);
}
