import { Navigate, Route, Routes, useParams } from "react-router";
import { ArtDefs } from "./components/Art";
import { Footer } from "./components/Footer";
import { GasNotice } from "./components/GasNotice";
import { Header } from "./components/Header";
import { NetworkBanner, useWrongNetwork } from "./components/NetworkBanner";
import { TabBar } from "./components/TabBar";
import { Explore } from "./pages/Explore";
import { Create } from "./pages/Create";

function Placeholder({ title }: { title: string }) {
  return (
    <div className="wrap">
      <h1>{title}</h1>
    </div>
  );
}

function WagerPlaceholder() {
  const { id } = useParams();
  return (
    <div className="wrap">
      <h1>Wager {id}</h1>
    </div>
  );
}

export default function App() {
  const wrongNetwork = useWrongNetwork();

  return (
    <div className="app">
      <ArtDefs />
      <Header />
      <NetworkBanner />
      <GasNotice />

      <main className={wrongNetwork ? "app-main is-blocked" : "app-main"}>
        <Routes>
          <Route path="/" element={<Explore />} />
          <Route path="/create" element={<Create />} />
          <Route path="/wager/:id" element={<WagerPlaceholder />} />
          <Route path="/me" element={<Placeholder title="My wagers" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <Footer />
      <TabBar />
    </div>
  );
}
