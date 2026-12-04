import { useState } from "react";
import { useConnection, useReadContracts } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { simulateContract, writeContract } from "wagmi/actions";
import { addresses } from "../../config/addresses";
import { mockFeedAbi } from "../../generated";
import { useToast } from "../../hooks/useToast";
import { FEED_DECIMALS } from "../../lib/format";
import { parseAmount } from "../../lib/parse";
import { config } from "../../wagmi";
import { TxButton } from "./TxButton";

export function FeedPricePanel({ now }: { now?: number }) {
  const chainId = baseSepolia.id;
  const { address } = useConnection();
  const toast = useToast();
  const [text, setText] = useState("");

  const reads = useReadContracts({
    contracts: [
      { address: addresses.feed, abi: mockFeedAbi, functionName: "lastUpdate", chainId },
      { address: addresses.feed, abi: mockFeedAbi, functionName: "COOLDOWN", chainId },
      { address: addresses.feed, abi: mockFeedAbi, functionName: "owner", chainId },
    ],
  });
  const d = reads.data;
  const lastUpdate = d?.[0]?.status === "success" ? Number(d[0].result) : undefined;
  const cooldown = d?.[1]?.status === "success" ? Number(d[1].result) : undefined;
  const owner = d?.[2]?.status === "success" ? d[2].result : undefined;
  const isOwner = !!address && !!owner && owner.toLowerCase() === address.toLowerCase();

  const remaining =
    isOwner || lastUpdate === undefined || cooldown === undefined || now === undefined
      ? 0
      : Math.max(0, lastUpdate + cooldown - now);

  const value = parseAmount(text, FEED_DECIMALS);

  return (
    <div className="card flat tight">
      <div className="sec-head">
        <span className="lbl">MOVE THE DEMO PRICE</span>
        <span className="hint-sm">Demo feed</span>
      </div>
      <p className="hp">Demo: anyone can move this price, once every 30 seconds.</p>
      <div className="in-wrap">
        <span className="m in-prefix" aria-hidden="true">$</span>
        <input
          className="in has-prefix"
          inputMode="decimal"
          autoComplete="off"
          placeholder="2250.00"
          aria-label="New demo price in USD"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {remaining > 0 && (
        <p className="hp-sm">
          Next update in <span className="m">{remaining}s</span>.
        </p>
      )}
      <TxButton
        label="Set price"
        className="b g wide"
        disabled={!address || value === undefined || value === 0n || remaining > 0}
        send={async () => {
          const { request } = await simulateContract(config, {
            address: addresses.feed,
            abi: mockFeedAbi,
            functionName: "setPrice",
            args: [value ?? 0n],
            chainId,
          });
          return writeContract(config, request);
        }}
        onDone={(r) => {
          if (r.ok) {
            setText("");
            toast("Price updated.");
          }
        }}
      />
    </div>
  );
}
