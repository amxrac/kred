import type { ContractFunctionReturnType } from "viem";
import { HOLD_SECONDS } from "../config/markets";
import type { kredAbi } from "../generated";

export type WagerData = ContractFunctionReturnType<
  typeof kredAbi,
  "view",
  "getWager"
>;
export type Wager = WagerData & { id: number };

export const STATUS = { None: 0, Open: 1, Settled: 2, Refundable: 3 } as const;
export const DIRECTION = { Above: 0, Below: 1 } as const;
export const MODE = { OneVOne: 0, Group: 1 } as const;
export const SIDE = { None: 0, Yes: 1, No: 2 } as const;
export const DURATION_LABEL = ["10 min", "1 day", "3 days", "7 days"];

export type Phase = "joining" | "live" | "ended";

export function isOneSided(w: Wager): boolean {
  return w.totalYes === 0n || w.totalNo === 0n;
}

export function phaseOf(w: Wager, now: number): Phase {
  if (w.status !== STATUS.Open) return "ended";
  if (now < w.lockTs) return "joining";
  if (now < w.deadline && !isOneSided(w)) return "live";
  return "ended";
}

export function isBeyond(
  direction: number,
  price: bigint,
  target: bigint,
): boolean {
  return direction === DIRECTION.Above ? price > target : price < target;
}

export function distancePct(price: bigint, target: bigint): number {
  return Number(((target - price) * 10_000n) / price) / 100;
}

export function signedPct(p: number): string {
  return `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(2)}%`;
}

export function payoutMultiple(pot: bigint, side: bigint): string {
  if (side === 0n) return "—";
  return `${(Number((pot * 100n) / side) / 100).toFixed(2)}×`;
}

export type HoldInfo = {
  since: number;
  firedAt: number;
  attempts: number;
  exhausted: boolean;
};

export function heldSeconds(
  hold: HoldInfo | undefined,
  lockTs: number,
  now: number,
): number | undefined {
  if (!hold || hold.since === 0) return undefined;
  const start = Math.max(hold.since, lockTs);
  return Math.min(Math.max(now - start, 0), HOLD_SECONDS);
}

export type DetailPhase =
  | "open"
  | "live"
  | "holding"
  | "settling"
  | "settledYes"
  | "deadline"
  | "settledNo"
  | "refundable";

export function detailPhase(
  w: Wager,
  now: number,
  hold?: HoldInfo,
): DetailPhase {
  if (w.status === STATUS.Settled)
    return w.winner === SIDE.Yes ? "settledYes" : "settledNo";
  if (w.status === STATUS.Refundable) return "refundable";
  if (now < w.lockTs) return "open";
  if (isOneSided(w)) return "refundable"; // locked with an empty side
  if (now >= w.deadline) return "deadline";
  if (hold && hold.attempts > 0) return "settling"; // callback requested
  if (heldSeconds(hold, w.lockTs, now) !== undefined) return "holding";
  return "live";
}

export const PHASE_BADGE: Record<DetailPhase, string> = {
  open: "OPEN",
  live: "LIVE",
  holding: "LIVE",
  settling: "SETTLING",
  settledYes: "SETTLED · YES",
  deadline: "DEADLINE PASSED",
  settledNo: "SETTLED · NO",
  refundable: "REFUNDABLE",
};

export function vsTargetPct(price: bigint, target: bigint): number {
  return Number(((price - target) * 10_000n) / target) / 100;
}
