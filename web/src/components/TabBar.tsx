import { NavLink } from "react-router";
import { useMintUsdc } from "../hooks/useMintUsdc";

export function TabBar() {
  const mint = useMintUsdc();

  return (
    <nav className="tb" aria-label="Main">
      <NavLink to="/" end className="tb-item">
        <i className="ti ti-compass" aria-hidden="true" />
        Explore
      </NavLink>
      <NavLink to="/me" className="tb-item">
        <i className="ti ti-ticket" aria-hidden="true" />
        My wagers
      </NavLink>
      <NavLink to="/create" className="tb-item">
        <i className="ti ti-plus" aria-hidden="true" />
        Create
      </NavLink>
      <button className="tb-item" disabled={mint.isBusy} onClick={mint.mint}>
        <i className="ti ti-coin" aria-hidden="true" />
        {mint.isBusy ? "Minting…" : "Mint"}
      </button>
    </nav>
  );
}
