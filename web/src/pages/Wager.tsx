import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { ActionPanel } from "../components/wager/ActionPanel";
import { FeedPricePanel } from "../components/wager/FeedPricePanel";
import { HoldBar } from "../components/wager/HoldBar";
import { PoolCard } from "../components/wager/PoolCard";
import { PriceChart } from "../components/wager/PriceChart";
import { ShareCard } from "../components/wager/ShareCard";
import { StatusTimeline } from "../components/wager/StatusTimeline";
import { useChainTime } from "../hooks/useChainTime";
import { useFeedHistory } from "../hooks/useFeedHistory";
import { useHoldProgress } from "../hooks/useHoldProgress";
import { useMarketPrices } from "../hooks/useMarketPrices";
import { usePoolHistory } from "../hooks/usePoolHistory";
import { useWager } from "../hooks/useWager";
import { formatPrice } from "../lib/format";
import {
  DIRECTION,
  DURATION_LABEL,
  MODE,
  PHASE_BADGE,
  SIDE,
  STATUS,
  detailPhase,
  heldSeconds,
  signedPct,
  vsTargetPct,
} from "../lib/status";
import { formatCountdown, formatRelative } from "../lib/time";

export function Wager() {
  const { id: idParam } = useParams();
  const id = Number(idParam);
  const valid = Number.isInteger(id) && id > 0;
  const [params] = useSearchParams();
  const initialSide = params.get("side") === "no" ? SIDE.No : SIDE.Yes;
  const navigate = useNavigate();

  const now = useChainTime();
  const { markets } = useMarketPrices();
  const { wager: w, player, isLoading, isError, refetch } = useWager(valid ? id : 0);
  const market = markets.find((m) => m.id === w?.marketId);

  const watching = !!w && w.status === STATUS.Open && now !== undefined && now >= w.lockTs;
  const hold = useHoldProgress(watching ? [id] : []).data?.get(id);

  const feedPoints = useFeedHistory(market?.kind === "feed");
  const poolPoints = usePoolHistory(market?.kind === "pool" ? market.price : undefined, now);
  const points = market?.kind === "feed" ? feedPoints : poolPoints;

  const back = () => (window.history.length > 1 ? navigate(-1) : navigate("/"));

  if (!valid || (w && w.status === STATUS.None)) {
    return (
      <div className="wrap">
        <div className="card err">
          <p className="err-title">Wager not found.</p>
          <p className="err-sub">There's no wager with this ID.</p>
          <Link className="b" to="/">
            Back to Explore
          </Link>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="wrap">
        <div className="card err">
          <div className="err-head">
            <i className="ti ti-alert-circle" aria-hidden="true" />
            <span className="lbl">COULDN'T LOAD</span>
          </div>
          <p className="err-title">This wager didn't load.</p>
          <p className="err-sub">Funds stay in the contract. Check your connection and try again.</p>
          <button type="button" className="b" onClick={refetch}>
            <i className="ti ti-refresh" aria-hidden="true" />
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (isLoading || !w || now === undefined) {
    return (
      <div className="wrap">
        <div className="sk" aria-busy="true" />
      </div>
    );
  }

  const phase = detailPhase(w, now, hold);
  const up = w.direction === DIRECTION.Above;
  const word = up ? "above" : "below";
  const price = market?.price;
  const ended = phase === "settledYes" || phase === "settledNo" || phase === "refundable";
  const showFeedPanel =
    market?.kind === "feed" && (phase === "open" || phase === "live" || phase === "holding" || phase === "settling");

  const clock: [string, string] =
    phase === "open"
      ? ["Locks in", formatCountdown(w.lockTs - now)]
      : phase === "live" || phase === "holding" || phase === "settling"
        ? ["Deadline in", formatCountdown(w.deadline - now)]
        : phase === "deadline"
          ? ["Deadline passed", formatRelative(w.deadline, now)]
          : ["Deadline", formatRelative(w.deadline, now)];

  return (
    <div className="wrap">
      <button type="button" className="nv back" onClick={back}>
        <i className="ti ti-arrow-left" aria-hidden="true" /> Back
      </button>

      <div className="w-head">
        <div>
          <div className="w-pills">
            <span className="pill">{w.mode === MODE.OneVOne ? "1 vs 1" : "Group"}</span>
            <span className="pill">
              {(phase === "live" || phase === "holding") && <span className="live-dot" aria-hidden="true" />}
              {phase === "settling" && <span className="spin sm" aria-hidden="true" />}
              {PHASE_BADGE[phase]}
            </span>
            <span className="pill">
              <i className="ti ti-clock" aria-hidden="true" />
              {DURATION_LABEL[w.duration] ?? ""}
            </span>
          </div>
          <h1 className="w-title">
            <span className="m">{market ? market.label.replace(/ /g, "") : `Market ${w.marketId}`}</span> {word}{" "}
            <span className="m">${formatPrice(w.target)}</span>
          </h1>
          <div className="w-sub">
            Wager #{w.id}
            {market && ` · Demo ${market.kind}`}
          </div>
        </div>
        <div className="w-clock">
          <div className="w-clock-lbl">{clock[0]}</div>
          <div className="m w-clock-val">{clock[1]}</div>
        </div>
      </div>

      <div className="lay2">
        <div className="col">
          <div className="card">
            <div className="price-top">
              <div>
                <div className="lbl soft">PRICE NOW</div>
                <div className="m big-price">{price !== undefined ? formatPrice(price) : "…"}</div>
              </div>
              {price !== undefined && (
                <div className="vs">
                  <div className="lbl soft">VS TARGET</div>
                  <div className="m vs-pct">{signedPct(vsTargetPct(price, w.target))}</div>
                  <div className="vs-word">
                    {price > w.target ? "Above target" : price < w.target ? "Below target" : "At target"}
                  </div>
                </div>
              )}
            </div>
            <PriceChart
              points={points}
              target={w.target}
              lockTs={w.lockTs}
              now={now}
              direction={w.direction}
              ended={ended}
            />
            <HoldBar phase={phase} held={heldSeconds(hold, w.lockTs, now)} up={up} />
          </div>
          <StatusTimeline w={w} phase={phase} now={now} hold={hold} />
        </div>

        <div className="col side">
          <ActionPanel w={w} phase={phase} now={now} player={player} initialSide={initialSide} />
          {showFeedPanel && <FeedPricePanel now={now} />}
          <PoolCard w={w} phase={phase} player={player} />
          <ShareCard id={w.id} />
        </div>
      </div>
    </div>
  );
}
