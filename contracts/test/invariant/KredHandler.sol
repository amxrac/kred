// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {Kred} from "../../src/Kred.sol";
import {IKred} from "../../src/interfaces/IKred.sol";
import {MockToken} from "../../src/mocks/MockToken.sol";

contract KredHandler is Test {
    Kred public immutable kred;
    MockToken public immutable usdc;
    address public immutable proxy;
    address public immutable reactive;

    address[] internal actors;
    uint256[] internal ids;

    uint256 public ghostDeposited; // all stakes taken in
    uint256 public ghostPaid; // all claims + refunds paid out
    mapping(uint256 => uint256) public paidPerWager;
    mapping(uint256 => uint8) internal lastStatus;
    bool public statusRegressed;
    bool public settleReverted;

    uint256 internal constant MAX_WAGERS = 40;
    uint256 internal constant TARGET = 2100e18;

    constructor(Kred kred_, MockToken usdc_, address proxy_, address reactive_) {
        kred = kred_;
        usdc = usdc_;
        proxy = proxy_;
        reactive = reactive_;
        for (uint256 i; i < 4; ++i) {
            address a = makeAddr(string.concat("actor", vm.toString(i)));
            actors.push(a);
            usdc.mint(a, 1e15);
            vm.prank(a);
            usdc.approve(address(kred_), type(uint256).max);
        }
    }

    function createWager(
        uint256 actorSeed,
        uint256 marketSeed,
        bool group,
        bool yes,
        bool above,
        uint128 stake,
        uint256 durationSeed,
        uint256 inviteeSeed
    ) external {
        if (ids.length >= MAX_WAGERS) return;
        address a = _actor(actorSeed);
        uint32 market = uint32(bound(marketSeed, 1, 2));
        stake = uint128(bound(stake, 1e6, 10_000e6));
        Kred.Duration d = Kred.Duration(bound(durationSeed, 0, 3));

        address invitee;
        if (!group && inviteeSeed % 2 == 1) {
            invitee = _actor(inviteeSeed);
            if (invitee == a) invitee = address(0);
        }

        vm.prank(a);
        try kred.createWager(
            market,
            above ? IKred.Direction.Above : IKred.Direction.Below,
            group ? Kred.Mode.Group : Kred.Mode.OneVOne,
            d,
            TARGET,
            yes ? Kred.Side.Yes : Kred.Side.No,
            stake,
            invitee
        ) returns (
            uint256 id
        ) {
            ids.push(id);
            lastStatus[id] = uint8(Kred.Status.Open);
            ghostDeposited += stake;
        } catch {}
        _checkStatuses();
    }

    function join(uint256 actorSeed, uint256 idSeed, bool yes, uint128 stake, bool matchCreator) external {
        if (ids.length == 0) return;
        uint256 id = _id(idSeed);
        address a = _actor(actorSeed);
        stake = uint128(bound(stake, 1e6, 10_000e6));
        Kred.Side side = yes ? Kred.Side.Yes : Kred.Side.No;

        Kred.Wager memory w = kred.getWager(id);
        if (w.mode == Kred.Mode.OneVOne && matchCreator) {
            (Kred.Side creatorSide,, uint128 creatorStake) = kred.players(id, w.creator);
            side = creatorSide == Kred.Side.Yes ? Kred.Side.No : Kred.Side.Yes;
            stake = creatorStake;
        }

        vm.prank(a);
        try kred.join(id, side, stake) {
            ghostDeposited += stake;
        } catch {}
        _checkStatuses();
    }

    function increaseStake(uint256 actorSeed, uint256 idSeed, uint128 amount) external {
        if (ids.length == 0) return;
        uint256 id = _id(idSeed);
        address a = _actor(actorSeed);
        amount = uint128(bound(amount, 1e6, 10_000e6));
        vm.prank(a);
        try kred.increaseStake(id, amount) {
            ghostDeposited += amount;
        } catch {}
        _checkStatuses();
    }

    function warp(uint256 secs) external {
        secs = bound(secs, 1, 2 days);
        vm.warp(block.timestamp + secs);
    }

    function settleYes(uint256 s1, uint256 s2, uint256 s3) external {
        if (ids.length == 0) return;
        uint256[] memory batch = new uint256[](3);
        batch[0] = _id(s1);
        batch[1] = _id(s2);
        batch[2] = _id(s3);
        vm.prank(proxy);
        try kred.settleYes(reactive, batch, 0) {}
        catch {
            settleReverted = true; // settleYes must never revert for valid callers
        }
        _checkStatuses();
    }

    function finalize(uint256 idSeed) external {
        if (ids.length == 0) return;
        try kred.finalize(_id(idSeed)) {} catch {}
        _checkStatuses();
    }

    function claim(uint256 actorSeed, uint256 idSeed) external {
        if (ids.length == 0) return;
        uint256 id = _id(idSeed);
        vm.prank(_actor(actorSeed));
        try kred.claim(id) returns (uint256 payout) {
            ghostPaid += payout;
            paidPerWager[id] += payout;
        } catch {}
        _checkStatuses();
    }

    function refund(uint256 actorSeed, uint256 idSeed) external {
        if (ids.length == 0) return;
        uint256 id = _id(idSeed);
        vm.prank(_actor(actorSeed));
        try kred.refund(id) returns (uint256 amount) {
            ghostPaid += amount;
            paidPerWager[id] += amount;
        } catch {}
        _checkStatuses();
    }

    function idsLength() external view returns (uint256) {
        return ids.length;
    }

    function idAt(uint256 i) external view returns (uint256) {
        return ids[i];
    }

    function actorsLength() external view returns (uint256) {
        return actors.length;
    }

    function actorAt(uint256 i) external view returns (address) {
        return actors[i];
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    function _id(uint256 seed) internal view returns (uint256) {
        return ids[seed % ids.length];
    }

    function _checkStatuses() internal {
        for (uint256 i; i < ids.length; ++i) {
            uint256 id = ids[i];
            uint8 s = uint8(kred.getWager(id).status);
            uint8 prev = lastStatus[id];
            if (prev != uint8(Kred.Status.Open) && s != prev) statusRegressed = true;
            lastStatus[id] = s;
        }
    }
}
