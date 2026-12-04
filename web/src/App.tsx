import { Navigate, Route, Routes, useParams } from "react-router";
import { Header } from "./components/Header";
import { NetworkBanner, useWrongNetwork } from "./components/NetworkBanner";
import { REPO_URL } from "./config/links";

function Placeholder({ title }: { title: string }) {
  return <h1>{title}</h1>;
}

function WagerPlaceholder() {
  const { id } = useParams();
  return <h1>Wager {id}</h1>;
}

export default function App() {
  const wrongNetwork = useWrongNetwork();

  return (
    <div className="app">
      <Header />
      <NetworkBanner />

      <main className={wrongNetwork ? "app-main is-blocked" : "app-main"}>
        <Routes>
          <Route path="/" element={<Placeholder title="Explore" />} />
          <Route path="/create" element={<Placeholder title="Create" />} />
          <Route path="/wager/:id" element={<WagerPlaceholder />} />
          <Route path="/me" element={<Placeholder title="My wagers" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <footer className="app-footer">
        <span>
          Testnet only. Test USDC has no value. Settlement runs on Reactive
          Network callbacks.
        </span>
        <a
          className="source-link"
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
        >
          <img
            src="/GitHub_Invertocat_Black.svg"
            alt=""
            width={16}
            height={16}
          />
          View source
        </a>
      </footer>
    </div>
  );
}
