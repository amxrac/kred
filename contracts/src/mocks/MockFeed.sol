// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract MockFeed is Ownable {
    struct Round {
        int256 answer;
        uint256 updatedAt;
    }

    uint8 public immutable decimals;
    string public description;
    uint256 public constant version = 1;

    uint256 public constant COOLDOWN = 30 seconds;

    uint80 public latestRound;
    uint256 public lastUpdate;

    mapping(uint80 => Round) private rounds;

    event AnswerUpdated(int256 indexed current, uint256 indexed roundId, uint256 updatedAt);

    /// Invalid price.
    error InvalidPrice();

    /// No data.
    error NoData();

    /// Cooldown still running. Non-owners can update again at `readyAt`.
    error CooldownActive(uint256 readyAt);

    constructor(uint8 decimals_, string memory description_, int256 initialAnswer) Ownable(msg.sender) {
        decimals = decimals_;
        description = description_;
        if (initialAnswer != 0) _setPrice(initialAnswer);
    }

    function setPrice(int256 newAnswer) external {
        if (msg.sender != owner()) {
            uint256 readyAt = lastUpdate + COOLDOWN;
            // forge-lint: disable-next-line(block-timestamp)
            require(block.timestamp >= readyAt, CooldownActive(readyAt));
        }
        _setPrice(newAnswer);
    }

    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        return getRoundData(latestRound);
    }

    function getRoundData(uint80 _roundId)
        public
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        Round memory r = rounds[_roundId];
        require(r.updatedAt != 0, NoData());
        return (_roundId, r.answer, r.updatedAt, r.updatedAt, _roundId);
    }

    function _setPrice(int256 newAnswer) internal {
        require(newAnswer > 0, InvalidPrice());
        uint80 id = ++latestRound;
        rounds[id] = Round(newAnswer, block.timestamp);
        lastUpdate = block.timestamp;
        emit AnswerUpdated(newAnswer, id, block.timestamp);
    }
}
