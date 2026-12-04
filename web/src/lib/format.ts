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
  fractionDigits = 2,
): string {
  return Number(formatUnits(value, decimals)).toLocaleString("en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

export const formatUsdc = (value: bigint) => formatAmount(value, USDC_DECIMALS);
export const formatPrice = (value: bigint) =>
  formatAmount(value, PRICE_DECIMALS);
