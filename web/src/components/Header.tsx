import { NavLink } from "react-router";
import { useConnection } from "wagmi";
import { useMintUsdc } from "../hooks/useMintUsdc";
import { useTheme } from "../hooks/useTheme";
import { WalletButton } from "./WalletButton";

export function Header() {
  const { isConnected } = useConnection();
  const { theme, toggle } = useTheme();
  const mint = useMintUsdc();

  const mintLabel =
    mint.status === "wallet"
      ? "Confirm in wallet…"
      : mint.status === "pending"
        ? "Minting…"
        : "Mint test USDC";

  return (
    <header className="hdr">
      <div className="hdr-left">
        <NavLink to="/" className="logo">
          <span className="logo-shadow" aria-hidden="true">
            kred
          </span>
          <span className="logo-text">kred</span>
        </NavLink>
        <nav className="nav dn" aria-label="Main">
          <NavLink to="/" end className="nv">
            Explore
          </NavLink>
          <NavLink to="/me" className="nv">
            My wagers
          </NavLink>
          <NavLink to="/create" className="nv">
            Create
          </NavLink>
        </nav>
      </div>

      <div className="hdr-right">
        <button
          className="ic"
          onClick={toggle}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        >
          <i
            className={`ti ti-${theme === "dark" ? "sun" : "moon"}`}
            aria-hidden="true"
          />
        </button>
        {isConnected && (
          <button
            className="b g sm dn"
            disabled={mint.isBusy}
            onClick={mint.mint}
          >
            <i className="ti ti-coin" aria-hidden="true" />
            {mintLabel}
          </button>
        )}
        <WalletButton />
      </div>
    </header>
  );
}
