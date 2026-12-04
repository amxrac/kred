import { useRef, useState } from "react";
import {
  useConnect,
  useConnection,
  useConnectors,
  useDisconnect,
  useReadContract,
  type Connector,
} from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { addresses } from "../config/addresses";
import { addressUrl } from "../config/links";
import { mockTokenAbi } from "../generated";
import { useDismiss } from "../hooks/useDismiss";
import { useToast } from "../hooks/useToast";
import { errorMessage } from "../lib/errors";
import { formatUsdc, shortAddress } from "../lib/format";

export function WalletButton({ block = false }: { block?: boolean }) {
  const { address, isConnected } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const disconnect = useDisconnect();
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, () => setOpen(false));

  const named = connectors.filter((c) => c.id !== "injected");
  const shown = named.length > 0 ? named : connectors;

  const balance = useReadContract({
    address: addresses.usdc,
    abi: mockTokenAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: baseSepolia.id,
    query: { enabled: !!address },
  });

  function connectWith(connector: Connector) {
    setOpen(false);
    connect.mutate(
      { connector },
      { onError: (e) => toast(errorMessage(e), 5000) },
    );
  }

  async function copyAddress() {
    setOpen(false);
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      toast("Address copied");
    } catch {
      toast("Couldn't copy. Copy it from your wallet.");
    }
  }

  if (!isConnected || !address) {
    const single = shown.length === 1;
    return (
      <div className={block ? "pop wide" : "pop"} ref={ref}>
        <button
          className={block ? "b lg wide" : "b sm"}
          disabled={connect.isPending}
          aria-haspopup={single ? undefined : "menu"}
          aria-expanded={single ? undefined : open}
          onClick={() => (single ? connectWith(shown[0]) : setOpen((o) => !o))}
        >
          {connect.isPending ? "Connecting…" : "Connect wallet"}
        </button>
        {open && (
          <div className={block ? "menu left" : "menu"} role="menu">
            {shown.map((c) => (
              <button
                key={c.uid}
                role="menuitem"
                className="menu-item"
                onClick={() => connectWith(c)}
              >
                {c.icon ? (
                  <img src={c.icon} alt="" width={20} height={20} />
                ) : (
                  <i className="ti ti-wallet" aria-hidden="true" />
                )}
                Connect {c.name === "Injected" ? "browser wallet" : c.name}
              </button>
            ))}
            <p className="menu-note">
              Recommended: MetaMask. Some wallets don't fully support Base
              Sepolia.
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="pop" ref={ref}>
      <button
        className="b g sm"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="m">{shortAddress(address)}</span>
        <span className="m dim dn">
          · {balance.data !== undefined ? formatUsdc(balance.data) : "…"} USDC
        </span>
        <i className="ti ti-chevron-down" aria-hidden="true" />
      </button>
      {open && (
        <div className="menu" role="menu">
          <button role="menuitem" className="menu-item" onClick={copyAddress}>
            <i className="ti ti-copy" aria-hidden="true" />
            Copy address
          </button>
          <a
            role="menuitem"
            className="menu-item"
            href={addressUrl(address)}
            target="_blank"
            rel="noreferrer"
            onClick={() => setOpen(false)}
          >
            <i className="ti ti-external-link" aria-hidden="true" />
            View on BaseScan
          </a>
          <button
            role="menuitem"
            className="menu-item"
            onClick={() => {
              setOpen(false);
              disconnect.mutate();
            }}
          >
            <i className="ti ti-logout" aria-hidden="true" />
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
