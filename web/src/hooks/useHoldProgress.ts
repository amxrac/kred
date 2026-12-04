import { useQuery } from "@tanstack/react-query";
import { readContract } from "wagmi/actions";
import { addresses } from "../config/addresses";
import { kredReactiveAbi } from "../generated";
import type { HoldInfo } from "../lib/status";
import { config, lasna } from "../wagmi";

export function useHoldProgress(ids: number[]) {
  return useQuery({
    queryKey: ["kredReactive", "watches", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const results = await Promise.all(
        ids.map((id) =>
          readContract(config, {
            address: addresses.reactive,
            abi: kredReactiveAbi,
            functionName: "watches",
            args: [BigInt(id)],
            chainId: lasna.id,
          }),
        ),
      );
      const map = new Map<number, HoldInfo>();
      results.forEach((r, i) =>
        map.set(ids[i], {
          since: r[4],
          firedAt: r[5],
          attempts: r[6],
          exhausted: r[7],
        }),
      );
      return map;
    },
  });
}
