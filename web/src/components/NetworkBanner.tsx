import { useConnection, useSwitchChain } from "wagmi";
import { baseSepolia } from "wagmi/chains";

export function useWrongNetwork(): boolean {
  const { isConnected, chainId } = useConnection();
  return isConnected && chainId !== baseSepolia.id;
}

export function NetworkBanner() {
  const wrongNetwork = useWrongNetwork();
  const switchChain = useSwitchChain();

  if (!wrongNetwork) return null;

  return (
    <div className="banner" role="alert">
      <i className="ti ti-alert-circle" aria-hidden="true" />
      <span>kred runs on Base Sepolia. Switch networks to continue.</span>
      <button
        className="b sm"
        disabled={switchChain.isPending}
        onClick={() => switchChain.mutate({ chainId: baseSepolia.id })}
      >
        {switchChain.isPending ? "Switching…" : "Switch to Base Sepolia"}
      </button>
      <span className="hint">
        If nothing happens, switch in your wallet. In MetaMask: Settings →
        Networks → Show test networks → Select Base Sepolia.
      </span>
      {switchChain.error && (
        <span className="hint">{switchChain.error.message}</span>
      )}
    </div>
  );
}
