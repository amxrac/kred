import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BaseError, UserRejectedRequestError, type Hash } from "viem";
import { waitForTransactionReceipt } from "wagmi/actions";
import { errorMessage } from "../lib/errors";
import { config } from "../wagmi";

const RECEIPT_TIMEOUT_MS = 120_000;
export type TxStatus =
  "idle" | "wallet" | "pending" | "confirmed" | "failed" | "rejected";

export function useTx() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<TxStatus>("idle");
  const [hash, setHash] = useState<Hash>();
  const [error, setError] = useState<string>();

  async function run(send: () => Promise<Hash>) {
    setStatus("wallet");
    setHash(undefined);
    setError(undefined);
    try {
      const txHash = await send();
      setHash(txHash);
      setStatus("pending");

      const receipt = await waitForTransactionReceipt(config, {
        hash: txHash,
        timeout: RECEIPT_TIMEOUT_MS,
      });
      await queryClient.invalidateQueries();

      if (receipt.status === "success") {
        setStatus("confirmed");
        return receipt;
      }
      setStatus("failed");
      setError("The transaction reverted on-chain.");
      return undefined;
    } catch (e) {
      const rejected =
        e instanceof BaseError &&
        !!e.walk((x) => x instanceof UserRejectedRequestError);
      setStatus(rejected ? "rejected" : "failed");
      setError(errorMessage(e));
      return undefined;
    }
  }

  return {
    run,
    status,
    hash,
    error,
    isBusy: status === "wallet" || status === "pending",
  };
}
