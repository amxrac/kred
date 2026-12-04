import { useReadContracts } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { pairAbi } from "../abi/pair";
import { addresses } from "../config/addresses";
import { MARKETS, type MarketId } from "../config/markets";
import { kredAbi, mockFeedAbi } from "../generated";

export type MarketView = {
  id: MarketId;
  label: string;
  kind: "feed" | "pool";
  price?: bigint;
  activeCount?: number;
};

const FEED_SCALE = 10n ** BigInt(18 - addresses.markets[0].feedDecimals);
const POOL = addresses.markets[1];
const QUOTE_SCALE = 10n ** BigInt(18 - POOL.quoteDecimals);
const ASSET_SCALE = 10n ** BigInt(18 - POOL.assetDecimals);
const WAD = 10n ** 18n;

export function useMarketPrices() {
  const chainId = baseSepolia.id;
  const res = useReadContracts({
    contracts: [
      {
        address: addresses.feed,
        abi: mockFeedAbi,
        functionName: "latestRoundData",
        chainId,
      },
      {
        address: addresses.pair,
        abi: pairAbi,
        functionName: "getReserves",
        chainId,
      },
      {
        address: addresses.pair,
        abi: pairAbi,
        functionName: "token0",
        chainId,
      },
      {
        address: addresses.kred,
        abi: kredAbi,
        functionName: "activeCount",
        args: [1],
        chainId,
      },
      {
        address: addresses.kred,
        abi: kredAbi,
        functionName: "activeCount",
        args: [2],
        chainId,
      },
    ],
  });

  const d = res.data;
  const feed = d?.[0];
  const reserves = d?.[1];
  const token0 = d?.[2];

  let feedPrice: bigint | undefined;
  if (feed?.status === "success") {
    const answer = feed.result[1];
    if (answer > 0n) feedPrice = answer * FEED_SCALE;
  }

  let poolPrice: bigint | undefined;
  if (reserves?.status === "success" && token0?.status === "success") {
    const [r0, r1] = reserves.result;
    const assetIsToken0 =
      token0.result.toLowerCase() === addresses.demo.toLowerCase();
    const assetR = assetIsToken0 ? r0 : r1; // DEMO
    const quoteR = assetIsToken0 ? r1 : r0; // USDC
    if (assetR > 0n && quoteR > 0n) {
      poolPrice = (quoteR * QUOTE_SCALE * WAD) / (assetR * ASSET_SCALE);
    }
  }

  const counts = [d?.[3], d?.[4]].map((r) =>
    r?.status === "success" ? Number(r.result) : undefined,
  );

  const markets: MarketView[] = MARKETS.map((m, i) => ({
    id: m.id,
    label: m.label,
    kind: m.kind,
    price: m.id === 1 ? feedPrice : poolPrice,
    activeCount: counts[i],
  }));

  return { markets, isLoading: res.isLoading, isError: res.isError };
}
