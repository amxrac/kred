import { useConnection, useReadContract } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { addresses } from "../config/addresses";
import { kredAbi } from "../generated";
import type { Wager, WagerData } from "../lib/status";

export type PlayerData = { side: number; claimed: boolean; stake: bigint };

export function useWager(id: number) {
  const chainId = baseSepolia.id;
  const { address } = useConnection();

  const wager = useReadContract({
    address: addresses.kred,
    abi: kredAbi,
    functionName: "getWager",
    args: [BigInt(id)],
    chainId,
    query: { enabled: id > 0 },
  });

  const player = useReadContract({
    address: addresses.kred,
    abi: kredAbi,
    functionName: "players",
    args: address ? [BigInt(id), address] : undefined,
    chainId,
    query: { enabled: id > 0 && !!address },
  });

  const w: Wager | undefined = wager.data
    ? { ...(wager.data as WagerData), id }
    : undefined;
  const p: PlayerData | undefined = player.data
    ? { side: player.data[0], claimed: player.data[1], stake: player.data[2] }
    : undefined;

  return {
    wager: w,
    player: p,
    isLoading: wager.isLoading,
    isError: wager.isError,
    refetch: () => void wager.refetch(),
  };
}
