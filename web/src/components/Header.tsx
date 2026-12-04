import { NavLink } from "react-router";
import { parseUnits } from "viem";
import {
  useConnect,
  useConnection,
  useConnectors,
  useDisconnect,
  useReadContract,
} from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { simulateContract, writeContract } from "wagmi/actions";
import { addresses } from "../config/addresses";
import { ETH_FAUCET, txUrl } from "../config/links";
import { mockTokenAbi } from "../generated";
import { useTx } from "../hooks/useTx";
import { errorMessage } from "../lib/errors";
import { formatUsdc, shortAddress, USDC_DECIMALS } from "../lib/format";
import { config } from "../wagmi";

const MINT_AMOUNT = parseUnits("1000", USDC_DECIMALS);

export function Header() {
  const { address, isConnected } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const disconnect = useDisconnect();
  const mint = useTx();

  const named = connectors.filter((c) => c.id !== "injected");
  const shownConnectors = named.length > 0 ? named : connectors;

  const balance = useReadContract({
    address: addresses.usdc,
    abi: mockTokenAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: baseSepolia.id,
    query: { enabled: !!address },
  });

  function mintUsdc() {
    if (!address) return;
    mint.run(async () => {
      const { request } = await simulateContract(config, {
        address: addresses.usdc,
        abi: mockTokenAbi,
        functionName: "mint",
        args: [address, MINT_AMOUNT],
        chainId: baseSepolia.id,
      });
      return writeContract(config, request);
    });
  }

  return (
    <header className="app-header">
      <NavLink to="/" className="logo">
        Kred
      </NavLink>

      <nav className="app-nav">
        <NavLink to="/" end>
          Explore
        </NavLink>
        <NavLink to="/me">My wagers</NavLink>
        <NavLink to="/create">Create</NavLink>
      </nav>

      <div className="wallet">
        {!isConnected && (
          <>
            {shownConnectors.map((connector) => (
              <button
                key={connector.uid}
                disabled={connect.isPending}
                onClick={() => connect.mutate({ connector })}
              >
                {connector.name === "Injected"
                  ? "Connect wallet"
                  : `Connect ${connector.name}`}
              </button>
            ))}
            {connect.error && (
              <span className="error">{errorMessage(connect.error)}</span>
            )}
          </>
        )}

        {isConnected && address && (
          <>
            <span className="balance">
              {balance.data !== undefined
                ? `${formatUsdc(balance.data)} USDC`
                : "… USDC"}
            </span>

            <button disabled={mint.isBusy} onClick={mintUsdc}>
              {mint.status === "wallet"
                ? "Confirm in wallet…"
                : mint.status === "pending"
                  ? "Minting…"
                  : "Mint 1,000 USDC"}
            </button>

            <a href={ETH_FAUCET} target="_blank" rel="noreferrer">
              Get test ETH (for gas)
            </a>

            <span className="address" title={address}>
              {shortAddress(address)}
            </span>
            <button onClick={() => disconnect.mutate()}>Disconnect</button>
          </>
        )}
      </div>

      {mint.hash && (
        <a href={txUrl(mint.hash)} target="_blank" rel="noreferrer">
          {mint.status === "confirmed" ? "Minted. View" : "View"} on BaseScan
        </a>
      )}
      {mint.error && <span className="error">{mint.error}</span>}
    </header>
  );
}
