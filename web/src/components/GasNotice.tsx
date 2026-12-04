import { useBalance, useConnection } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { ETH_FAUCET } from "../config/links";

export function GasNotice() {
  const { address, isConnected, chainId } = useConnection();
  const balance = useBalance({
    address,
    chainId: baseSepolia.id,
    query: { enabled: !!address },
  });

  if (!isConnected || chainId !== baseSepolia.id) return null;
  if (balance.data?.value !== 0n) return null;

  return (
    <div className="banner" role="status">
      <i className="ti ti-alert-circle" aria-hidden="true" />
      <span>You need test ETH on Base Sepolia to pay gas.</span>
      <a className="b sm" href={ETH_FAUCET} target="_blank" rel="noreferrer">
        Get test ETH
      </a>
    </div>
  );
}
