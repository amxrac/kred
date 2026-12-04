import { useMemo } from "react";
import { useReadContract, useReadContracts } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { addresses } from "../config/addresses";
import { kredAbi } from "../generated";
import type { Wager, WagerData } from "../lib/status";

export function useWagers() {
  const chainId = baseSepolia.id;
  const next = useReadContract({
    address: addresses.kred,
    abi: kredAbi,
    functionName: "nextWagerId",
    chainId,
  });

  const count = next.data !== undefined ? Number(next.data) : 0;
  const ids = useMemo(
    () => Array.from({ length: count }, (_, i) => count - i),
    [count],
  );

  const reads = useReadContracts({
    contracts: ids.map((id) => ({
      address: addresses.kred,
      abi: kredAbi,
      functionName: "getWager" as const,
      args: [BigInt(id)] as const,
      chainId,
    })),
    query: { enabled: ids.length > 0 },
  });

  const wagers: Wager[] = [];
  reads.data?.forEach((r, i) => {
    if (r.status === "success")
      wagers.push({ ...(r.result as WagerData), id: ids[i] });
  });

  return {
    wagers,
    isLoading: next.isLoading || (ids.length > 0 && reads.isLoading),
    isError: next.isError || reads.isError,
    refetch: () => {
      void next.refetch();
      void reads.refetch();
    },
  };
}
