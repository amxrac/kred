export type MarketId = 1 | 2;

export const MARKETS = [
  { id: 1, label: "DEMO / USD", kind: "feed" },
  { id: 2, label: "DEMO / USDC", kind: "pool" },
] as const satisfies readonly {
  id: MarketId;
  label: string;
  kind: "feed" | "pool";
}[];

export const MAX_ACTIVE_PER_MARKET = 20;
export const HOLD_SECONDS = 60;
export const JOIN_WINDOW_SECONDS = 1800;
export const MIN_STAKE = 1_000_000n;
export const DURATION_SECONDS = [600, 86400, 259200, 604800];
export const RETRY_AFTER_SECONDS = 120;
export const MAX_ATTEMPTS = 2;
