import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  BaseError,
  UserRejectedRequestError,
  type Hash,
  type TransactionReceipt,
} from "viem";
import { waitForTransactionReceipt } from "wagmi/actions";
import { errorMessage } from "../lib/errors";
import { config } from "../wagmi";

const RECEIPT_TIMEOUT_MS = 120_000;

export type TxStatus =
  "idle" | "wallet" | "pending" | "confirmed" | "failed" | "rejected";

export type TxResult =
  | { ok: true; hash: Hash; receipt: TransactionReceipt }
  | { ok: false; hash?: Hash; message: string; rejected: boolean };

export function useTx() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<TxStatus>("idle");
  const [hash, setHash] = useState<Hash>();
  const [error, setError] = useState<string>();

  async function run(send: () => Promise<Hash>): Promise<TxResult> {
    setStatus("wallet");
    setHash(undefined);
    setError(undefined);
    let txHash: Hash | undefined;
    try {
      txHash = await send();
      setHash(txHash);
      setStatus("pending");

      const receipt = await waitForTransactionReceipt(config, {
        hash: txHash,
        timeout: RECEIPT_TIMEOUT_MS,
      });
      await queryClient.invalidateQueries();

      if (receipt.status === "success") {
        setStatus("confirmed");
        return { ok: true, hash: txHash, receipt };
      }
      const message = "The transaction reverted on-chain.";
      setStatus("failed");
      setError(message);
      return { ok: false, hash: txHash, message, rejected: false };
    } catch (e) {
      const rejected =
        e instanceof BaseError &&
        !!e.walk((x) => x instanceof UserRejectedRequestError);
      const message = errorMessage(e);
      setStatus(rejected ? "rejected" : "failed");
      setError(message);
      return { ok: false, hash: txHash, message, rejected };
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
