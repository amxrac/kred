import { useState } from "react";
import type { Hash } from "viem";
import { useConnection, useReadContract } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { simulateContract, writeContract } from "wagmi/actions";
import { addresses } from "../../config/addresses";
import { mockTokenAbi } from "../../generated";
import { useTx, type TxResult } from "../../hooks/useTx";
import { formatUsdc } from "../../lib/format";
import { config } from "../../wagmi";
import { FieldError } from "../FieldError";

export function TwoStep({
  amount,
  actionLabel,
  validate,
  send,
  onDone,
}: {
  amount?: bigint;
  actionLabel: string;
  validate: () => string | undefined;
  send: () => Promise<Hash>;
  onDone?: (r: TxResult) => void;
}) {
  const chainId = baseSepolia.id;
  const { address } = useConnection();
  const approveTx = useTx();
  const actionTx = useTx();
  const [error, setError] = useState<string>();

  const allowance = useReadContract({
    address: addresses.usdc,
    abi: mockTokenAbi,
    functionName: "allowance",
    args: address ? [address, addresses.kred] : undefined,
    chainId,
    query: { enabled: !!address },
  });
  const needsApproval =
    amount === undefined || allowance.data === undefined || allowance.data < amount;
  const busy = approveTx.isBusy || actionTx.isBusy;

  async function go() {
    const v = validate();
    setError(v);
    if (v || amount === undefined) return;

    if (needsApproval) {
      const r = await approveTx.run(async () => {
        const { request } = await simulateContract(config, {
          address: addresses.usdc,
          abi: mockTokenAbi,
          functionName: "approve",
          args: [addresses.kred, amount],
          chainId,
        });
        return writeContract(config, request);
      });
      if (!r.ok) setError(r.message);
      return;
    }

    const r = await actionTx.run(send);
    if (!r.ok) setError(r.message);
    onDone?.(r);
  }

  const label = approveTx.isBusy ? (
    <>
      <span className="spin" aria-hidden="true" />
      {approveTx.status === "wallet" ? "Approving in wallet…" : "Approving…"}
    </>
  ) : actionTx.isBusy ? (
    <>
      <span className="spin" aria-hidden="true" />
      Confirming…
    </>
  ) : needsApproval ? (
    `Approve ${amount !== undefined ? formatUsdc(amount) : ""} USDC`
  ) : (
    actionLabel
  );

  return (
    <div className="f">
      <div className="steps">
        <span className={needsApproval ? "step" : "step done"}>
          {needsApproval ? (
            <span className="dot sm">1</span>
          ) : (
            <i className="ti ti-circle-check" aria-hidden="true" />
          )}
          Approve USDC
        </span>
        <span className={needsApproval ? "step done" : "step"}>
          <span className="dot sm">2</span>
          {actionLabel}
        </span>
      </div>
      <button type="button" className="b lg wide" disabled={busy} aria-busy={busy} onClick={go}>
        {label}
      </button>
      <FieldError text={error} />
    </div>
  );
}
