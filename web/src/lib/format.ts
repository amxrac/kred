import { formatUnits } from "viem";

export const USDC_DECIMALS = 6;
export const FEED_DECIMALS = 8;
export const PRICE_DECIMALS = 18;

export function shortAddress(address: string): string {
  return `${address.slice(0, 5)}…${address.slice(-4)}`;
}

export function formatAmount(
  value: bigint,
  decimals: number,
  minFraction = 2,
  maxFraction = 2,
): string {
  return Number(formatUnits(value, decimals)).toLocaleString("en-US", {
    minimumFractionDigits: minFraction,
    maximumFractionDigits: maxFraction,
  });
}

export const formatUsdc = (v: bigint) => formatAmount(v, USDC_DECIMALS);
export const formatUsdcShort = (v: bigint) =>
  formatAmount(v, USDC_DECIMALS, 0, 2);
export const formatPrice = (v: bigint) => formatAmount(v, PRICE_DECIMALS);
