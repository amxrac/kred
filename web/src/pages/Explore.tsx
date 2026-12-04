import { useMemo, useState } from "react";
import { Link } from "react-router";
import { zeroAddress } from "viem";
import { useConnection } from "wagmi";
import { HeroArt, TicketArt } from "../components/Art";
import { Filters, type ModeFilter, type StatusFilter } from "../components/explore/Filters";
import { MarketTabs } from "../components/explore/MarketTabs";
import { WagerCard } from "../components/explore/WagerCard";
import type { MarketId } from "../config/markets";
import { useChainTime } from "../hooks/useChainTime";
import { useHoldProgress } from "../hooks/useHoldProgress";
import { useMarketPrices } from "../hooks/useMarketPrices";
import { useWagers } from "../hooks/useWagers";
import { MODE, phaseOf, type Wager } from "../lib/status";

type Item = { wager: Wager; phase: "joining" | "live" };

export function Explore() {
  const { address, isConnected } = useConnection();
  const now = useChainTime();
  const { markets } = useMarketPrices();
  const wagers = useWagers();

  const [marketId, setMarketId] = useState<MarketId | 0>(0);
  const [status, setStatus] = useState<StatusFilter>("all");
  const [mode, setMode] = useState<ModeFilter>("all");

  const items = useMemo<Item[]>(() => {
    if (now === undefined) return [];
    const me = address?.toLowerCase();
    return wagers.wagers.flatMap((w) => {
      const phase = phaseOf(w, now);
      if (phase === "ended") return [];
      if (
        w.mode === MODE.OneVOne &&
        w.invitee !== zeroAddress &&
        me !== w.invitee.toLowerCase() &&
        me !== w.creator.toLowerCase()
      ) {
        return [];
      }
      return [{ wager: w, phase }];
    });
  }, [wagers.wagers, now, address]);

  const liveIds = useMemo(
    () => items.filter((i) => i.phase === "live").map((i) => i.wager.id),
    [items],
  );
  const hold = useHoldProgress(liveIds);

  const base = items.filter(
    (i) =>
      (marketId === 0 || i.wager.marketId === marketId) &&
      (mode === "all" ||
        (mode === "1v1" ? i.wager.mode === MODE.OneVOne : i.wager.mode === MODE.Group)),
  );
  const counts: Record<StatusFilter, number> = {
    all: base.length,
    joining: base.filter((i) => i.phase === "joining").length,
    live: base.filter((i) => i.phase === "live").length,
  };
  const shown = base.filter((i) => status === "all" || i.phase === status);

  function clearFilters() {
    setMarketId(0);
    setStatus("all");
    setMode("all");
  }

  let body;
  if (wagers.isLoading || now === undefined) {
    body = (
      <div className="grid" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="sk" />
        ))}
      </div>
    );
  } else if (wagers.isError) {
    body = (
      <div className="card err">
        <div className="err-head">
          <i className="ti ti-alert-circle" aria-hidden="true" />
          <span className="lbl">COULDN'T LOAD</span>
        </div>
        <p className="err-title">Wagers didn't load.</p>
        <p className="err-sub">
          Funds in wagers stay in the contract. Check your connection and try again.
        </p>
        <button type="button" className="b" onClick={wagers.refetch}>
          <i className="ti ti-refresh" aria-hidden="true" />
          Try again
        </button>
      </div>
    );
  } else if (shown.length === 0) {
    const none = items.length === 0;
    body = (
      <div className="card empty">
        <TicketArt />
        <p className="empty-title">{none ? "Start the first wager" : "No wagers match"}</p>
        <p className="empty-sub">
          {none
            ? "Pick a target. Someone takes the other side."
            : "Try another market, status or mode."}
        </p>
        {none ? (
          <Link className="b" to="/create">
            <i className="ti ti-plus" aria-hidden="true" />
            Create wager
          </Link>
        ) : (
          <button type="button" className="b g" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </div>
    );
  } else {
    body = (
      <div className="grid">
        {shown.map(({ wager, phase }) => (
          <WagerCard
            key={wager.id}
            wager={wager}
            phase={phase}
            market={markets.find((m) => m.id === wager.marketId)}
            now={now}
            hold={hold.data?.get(wager.id)}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="wrap">
      <section className="hero">
        <div>
          <h1 className="hh">
            Call the price. <span className="hero-hl">Hold the line.</span>
          </h1>
          <p className="hero-sub">
            Wagers settle on their own when the price holds past the target.
          </p>
          {!isConnected && (
            <p className="hero-nw">
              <i className="ti ti-wallet" aria-hidden="true" />
              Connect a wallet to join or create.
            </p>
          )}
        </div>
        <div className="dn">
          <HeroArt />
        </div>
      </section>

      <MarketTabs markets={markets} selected={marketId} onSelect={setMarketId} />
      <Filters
        status={status}
        mode={mode}
        counts={counts}
        onStatus={setStatus}
        onMode={setMode}
      />
      {body}
    </div>
  );
}
