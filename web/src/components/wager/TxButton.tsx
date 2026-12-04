import { useState } from "react";
import type { Hash } from "viem";
import { txUrl } from "../../config/links";
import { useTx, type TxResult } from "../../hooks/useTx";
import { FieldError } from "../FieldError";

export function TxButton({
  label,
  send,
  onDone,
  disabled = false,
  className = "b lg wide",
}: {
  label: string;
  send: () => Promise<Hash>;
  onDone?: (r: TxResult) => void;
  disabled?: boolean;
  className?: string;
}) {
  const tx = useTx();
  const [error, setError] = useState<string>();

  async function go() {
    const r = await tx.run(send);
    setError(r.ok ? undefined : r.message);
    onDone?.(r);
  }

  return (
    <div className="f">
      <button
        type="button"
        className={className}
        disabled={disabled || tx.isBusy}
        aria-busy={tx.isBusy}
        onClick={go}
      >
        {tx.isBusy ? (
          <>
            <span className="spin" aria-hidden="true" />
            {tx.status === "wallet" ? "Confirm in wallet…" : "Confirming…"}
          </>
        ) : (
          label
        )}
      </button>
      <FieldError text={error} />
      {tx.status === "confirmed" && tx.hash && (
        <a className="hp" href={txUrl(tx.hash)} target="_blank" rel="noreferrer">
          View transaction
        </a>
      )}
    </div>
  );
}
