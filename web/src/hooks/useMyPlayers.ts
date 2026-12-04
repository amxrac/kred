import { zeroAddress } from "viem";
import { useConnection, useReadContracts } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { addresses } from "../config/addresses";
import { kredAbi } from "../generated";
import type { PlayerData } from "./useWager";

export function useMyPlayers(ids: number[]) {
  const chainId = baseSepolia.id;
  const { address } = useConnection();

  const reads = useReadContracts({
    contracts: ids.map((id) => ({
      address: addresses.kred,
      abi: kredAbi,
      functionName: "players" as const,
      args: [BigInt(id), address ?? zeroAddress] as const,
      chainId,
    })),
    query: { enabled: !!address && ids.length > 0 },
  });

  const players = new Map<number, PlayerData>();
  reads.data?.forEach((r, i) => {
    if (r.status !== "success") return;
    const [side, claimed, stake] = r.result as readonly [
      number,
      boolean,
      bigint,
    ];
    if (side !== 0) players.set(ids[i], { side, claimed, stake });
  });

  return {
    players,
    isLoading: !!address && ids.length > 0 && reads.isLoading,
    isError: reads.isError,
    refetch: () => void reads.refetch(),
  };
}
