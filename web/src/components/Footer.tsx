import { REPO_URL } from "../config/links";
import { NavLink } from "react-router";

export function Footer() {
  return (
    <footer className="ft">
      <div className="ft-in">
        <p>
          <b>Testnet only.</b> Stakes use test USDC with no real value.
          Settlement runs on Reactive Network callbacks.
        </p>
        <span className="ft-links">
          <NavLink to="/how" className="src">
            <span>How it works & FAQ</span>
          </NavLink>
          <a className="src" href={REPO_URL} target="_blank" rel="noopener noreferrer">
            <i className="ti ti-brand-github" aria-hidden="true" />
            <span>View source</span>
            <span className="sr-only"> (opens GitHub in a new tab)</span>
          </a>
        </span>

      </div>
    </footer>
  );
}
