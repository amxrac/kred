// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IPayable} from "@reactive/src/interfaces/IPayable.sol";
import {Kred} from "../../src/Kred.sol";
import {MockToken} from "../../src/mocks/MockToken.sol";
import {MockSystem} from "../harness/MockSystem.sol";
import {KredHandler} from "./KredHandler.sol";

contract KredInvariantTest is Test {
    Kred internal kred;
    MockToken internal usdc;
    MockSystem internal proxy;
    KredHandler internal handler;
    address internal reactive = makeAddr("reactive");

    function setUp() public {
        vm.warp(1_000_000);
        usdc = new MockToken("Mock USDC", "USDC", 6);
        proxy = new MockSystem();

        Kred.Market[] memory mk = new Kred.Market[](2);
        mk[0] = Kred.Market(Kred.SourceType.Feed, makeAddr("feed"), "feed");
        mk[1] = Kred.Market(Kred.SourceType.Pool, makeAddr("pair"), "pool");
        kred = new Kred(IPayable(payable(address(proxy))), reactive, IERC20(address(usdc)), mk);

        handler = new KredHandler(kred, usdc, address(proxy), reactive);

        bytes4[] memory selectors = new bytes4[](8);
        selectors[0] = KredHandler.createWager.selector;
        selectors[1] = KredHandler.join.selector;
        selectors[2] = KredHandler.increaseStake.selector;
        selectors[3] = KredHandler.warp.selector;
        selectors[4] = KredHandler.settleYes.selector;
        selectors[5] = KredHandler.finalize.selector;
        selectors[6] = KredHandler.claim.selector;
        selectors[7] = KredHandler.refund.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
        targetContract(address(handler));
    }

    function invariant_BalanceMatchesGhostAccounting() public view {
        assertEq(usdc.balanceOf(address(kred)), handler.ghostDeposited() - handler.ghostPaid());
    }

    function invariant_Solvent() public view {
        assertGe(usdc.balanceOf(address(kred)), _owed());
    }

    function invariant_StakeTotalsMatchPlayers() public view {
        uint256 n = handler.idsLength();
        for (uint256 i; i < n; ++i) {
            uint256 id = handler.idAt(i);
            (uint256 yesSum, uint256 noSum) = _sideSums(id);
            Kred.Wager memory w = kred.getWager(id);
            assertEq(w.totalYes, yesSum);
            assertEq(w.totalNo, noSum);
        }
    }

    function invariant_ActiveCountMatchesOpenWagers() public view {
        uint16 max = kred.MAX_ACTIVE_PER_MARKET();
        for (uint32 m = 1; m <= 2; ++m) {
            uint256 open;
            uint256 n = handler.idsLength();
            for (uint256 i; i < n; ++i) {
                Kred.Wager memory w = kred.getWager(handler.idAt(i));
                if (w.marketId == m && w.status == Kred.Status.Open) open++;
            }
            assertEq(kred.activeCount(m), open);
            assertLe(kred.activeCount(m), max);
        }
    }

    function invariant_PaidNeverExceedsPot() public view {
        assertLe(handler.ghostPaid(), handler.ghostDeposited());
        uint256 n = handler.idsLength();
        for (uint256 i; i < n; ++i) {
            uint256 id = handler.idAt(i);
            Kred.Wager memory w = kred.getWager(id);
            assertLe(handler.paidPerWager(id), uint256(w.totalYes) + w.totalNo);
        }
    }

    function invariant_StatusNeverRegresses() public view {
        assertFalse(handler.statusRegressed());
    }

    function invariant_OutcomesConsistent() public view {
        uint256 n = handler.idsLength();
        for (uint256 i; i < n; ++i) {
            Kred.Wager memory w = kred.getWager(handler.idAt(i));
            if (w.status == Kred.Status.Settled) {
                assertTrue(w.winner == Kred.Side.Yes || w.winner == Kred.Side.No);
                assertGt(w.totalYes, 0);
                assertGt(w.totalNo, 0);
            } else if (w.status == Kred.Status.Refundable) {
                assertEq(uint8(w.winner), uint8(Kred.Side.None));
                assertTrue(w.totalYes == 0 || w.totalNo == 0);
            } else {
                assertEq(uint8(w.winner), uint8(Kred.Side.None));
            }
        }
    }

    function invariant_SettleYesNeverReverts() public view {
        assertFalse(handler.settleReverted());
    }

    function _sideSums(uint256 id) internal view returns (uint256 yesSum, uint256 noSum) {
        uint256 a = handler.actorsLength();
        for (uint256 j; j < a; ++j) {
            (Kred.Side side,, uint128 stake) = kred.players(id, handler.actorAt(j));
            if (side == Kred.Side.Yes) yesSum += stake;
            else if (side == Kred.Side.No) noSum += stake;
        }
    }

    function _owed() internal view returns (uint256 owed) {
        uint256 n = handler.idsLength();
        uint256 a = handler.actorsLength();
        for (uint256 i; i < n; ++i) {
            uint256 id = handler.idAt(i);
            Kred.Wager memory w = kred.getWager(id);
            uint256 pot = uint256(w.totalYes) + w.totalNo;

            if (w.status == Kred.Status.Open) {
                owed += pot;
            } else if (w.status == Kred.Status.Settled) {
                uint256 totalWin = w.winner == Kred.Side.Yes ? w.totalYes : w.totalNo;
                if (totalWin == 0) continue;
                for (uint256 j; j < a; ++j) {
                    (Kred.Side side, bool claimed, uint128 stake) = kred.players(id, handler.actorAt(j));
                    if (side == w.winner && !claimed) owed += (uint256(stake) * pot) / totalWin;
                }
            } else if (w.status == Kred.Status.Refundable) {
                for (uint256 j; j < a; ++j) {
                    (Kred.Side side, bool claimed, uint128 stake) = kred.players(id, handler.actorAt(j));
                    if (side != Kred.Side.None && !claimed) owed += stake;
                }
            }
        }
    }
}
