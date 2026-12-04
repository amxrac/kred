import { parseUnits } from "viem";

export function parseAmount(
  text: string,
  decimals: number,
): bigint | undefined {
  const t = text.replace(/,/g, "").trim();
  if (!/^\d*\.?\d+$/.test(t)) return undefined;
  if ((t.split(".")[1] ?? "").length > decimals) return undefined;
  return parseUnits(t, decimals);
}
