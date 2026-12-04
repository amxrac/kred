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
