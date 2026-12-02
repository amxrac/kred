// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {MockFeed} from "../src/mocks/MockFeed.sol";

contract MockFeedCooldownTest is Test {
    MockFeed internal feed;
    address internal judge = makeAddr("judge");
    address internal other = makeAddr("other");

    function setUp() public {
        vm.warp(1_000_000);
        feed = new MockFeed(8, "DEMO / USD", 0);
    }

    function test_NonOwner_FirstUpdateAllowed() public {
        vm.prank(judge);
        feed.setPrice(2000e8);
        assertEq(feed.lastUpdate(), block.timestamp);
    }

    function test_NonOwner_RevertsWithinCooldown() public {
        vm.prank(judge);
        feed.setPrice(2000e8);

        uint256 readyAt = block.timestamp + feed.COOLDOWN();
        vm.warp(readyAt - 1);
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(MockFeed.CooldownActive.selector, readyAt));
        feed.setPrice(2100e8);
    }

    function test_NonOwner_AllowedAfterCooldown() public {
        vm.prank(judge);
        feed.setPrice(2000e8);

        vm.warp(block.timestamp + feed.COOLDOWN());
        vm.prank(other);
        feed.setPrice(2100e8);
        (, int256 answer,,,) = feed.latestRoundData();
        assertEq(answer, 2100e8);
    }

    function test_Owner_NeverBlocked() public {
        feed.setPrice(2000e8);
        feed.setPrice(2100e8);
        feed.setPrice(2200e8);
        assertEq(feed.latestRound(), 3);
    }

    function test_OwnerUpdate_RestartsCooldown() public {
        vm.prank(judge);
        feed.setPrice(2000e8);

        vm.warp(block.timestamp + feed.COOLDOWN() - 5);
        feed.setPrice(2100e8);

        vm.warp(block.timestamp + 10);
        uint256 readyAt = feed.lastUpdate() + feed.COOLDOWN();
        vm.prank(judge);
        vm.expectRevert(abi.encodeWithSelector(MockFeed.CooldownActive.selector, readyAt));
        feed.setPrice(2200e8);
    }

    function test_InitialPrice_StartsCooldown() public {
        MockFeed seeded = new MockFeed(8, "DEMO / USD", 2000e8);
        assertEq(seeded.lastUpdate(), block.timestamp);
        uint256 readyAt = block.timestamp + seeded.COOLDOWN();
        vm.prank(judge);
        vm.expectRevert(abi.encodeWithSelector(MockFeed.CooldownActive.selector, readyAt));
        seeded.setPrice(2100e8);
    }

    function testFuzz_NonOwner_CooldownBoundary(uint256 wait) public {
        wait = bound(wait, 0, 60);
        vm.prank(judge);
        feed.setPrice(2000e8);
        uint256 cooldown = feed.COOLDOWN();
        uint256 readyAt = feed.lastUpdate() + cooldown;
        vm.warp(block.timestamp + wait);

        if (wait < cooldown) {
            vm.expectRevert(abi.encodeWithSelector(MockFeed.CooldownActive.selector, readyAt));
        }
        vm.prank(other);
        feed.setPrice(2100e8);
    }
}
