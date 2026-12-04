import { useMemo } from "react";
import { useReadContract, useReadContracts } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { addresses } from "../config/addresses";
import { mockFeedAbi } from "../generated";
import { FEED_DECIMALS } from "../lib/format";

export type PricePoint = { t: number; price: bigint };

const FEED_SCALE = 10n ** BigInt(18 - FEED_DECIMALS);

export function useFeedHistory(enabled: boolean): PricePoint[] {
  const chainId = baseSepolia.id;
  const latest = useReadContract({
    address: addresses.feed,
    abi: mockFeedAbi,
    functionName: "latestRound",
    chainId,
    query: { enabled },
  });

  const n = latest.data !== undefined ? Number(latest.data) : 0;
  const ids = useMemo(() => {
    const count = Math.min(n, 20);
    return Array.from({ length: count }, (_, i) => BigInt(n - count + 1 + i));
  }, [n]);

  const rounds = useReadContracts({
    contracts: ids.map((id) => ({
      address: addresses.feed,
      abi: mockFeedAbi,
      functionName: "getRoundData" as const,
      args: [id] as const,
      chainId,
    })),
    query: { enabled: enabled && ids.length > 0 },
  });

  return useMemo(() => {
    const out: PricePoint[] = [];
    rounds.data?.forEach((r) => {
      if (r.status !== "success") return;
      const [, answer, , updatedAt] = r.result as readonly [
        bigint,
        bigint,
        bigint,
        bigint,
        bigint,
      ];
      if (answer > 0n)
        out.push({ t: Number(updatedAt), price: answer * FEED_SCALE });
    });
    return out;
  }, [rounds.data]);
}
