import { Navigate, Route, Routes } from "react-router";
import { ArtDefs } from "./components/Art";
import { Footer } from "./components/Footer";
import { GasNotice } from "./components/GasNotice";
import { Header } from "./components/Header";
import { NetworkBanner, useWrongNetwork } from "./components/NetworkBanner";
import { TabBar } from "./components/TabBar";
import { Explore } from "./pages/Explore";
import { Create } from "./pages/Create";
import { Wager } from "./pages/Wager";
import { MyWagers } from "./pages/MyWagers";
import { HowItWorks } from "./pages/HowItWorks";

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
          <Route path="/wager/:id" element={<Wager />} />
          <Route path="/me" element={<MyWagers />} />
          <Route path="/how" element={<HowItWorks />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <Footer />
      <TabBar />
    </div>
  );
}
