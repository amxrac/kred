import { Link } from "react-router";
import { HOLD_SECONDS } from "../../config/markets";
import type { MarketView } from "../../hooks/useMarketPrices";
import {
  formatPrice,
  formatUsdc,
  formatUsdcShort,
  shortAddress,
} from "../../lib/format";
import {
  DIRECTION,
  DURATION_LABEL,
  MODE,
  distancePct,
  heldSeconds,
  isBeyond,
  payoutMultiple,
  signedPct,
  type HoldInfo,
  type Wager,
} from "../../lib/status";
import { formatCountdown } from "../../lib/time";

type Props = {
  wager: Wager;
  phase: "joining" | "live";
  market?: MarketView;
  now: number;
  hold?: HoldInfo;
};

function HoldLine({ up, held, beyond }: { up: boolean; held?: number; beyond: boolean }) {
  const word = up ? "above" : "below";
  if (held !== undefined) {
    if (held >= HOLD_SECONDS) return <p className="muted-line">Hold met. Settling…</p>;
    return (
      <div className="hold">
        <div className="hold-row">
          <span>Holding {word}</span>
          <span className="m">
            {held}s / {HOLD_SECONDS}s
          </span>
        </div>
        <div className="bar thin">
          <span className="bar-hold" style={{ width: `${(held / HOLD_SECONDS) * 100}%` }} />
        </div>
      </div>
    );
  }
  if (beyond) return <p className="muted-line">Beyond target. Hold starting…</p>;
  return <p className="muted-line">Not {word} target. No wins at deadline.</p>;
}

export function WagerCard({ wager: w, phase, market, now, hold }: Props) {
  const up = w.direction === DIRECTION.Above;
  const word = up ? "above" : "below";
  const oneVOne = w.mode === MODE.OneVOne;
  const live = phase === "live";
  const pot = w.totalYes + w.totalNo;
  const price = market?.price;
  const beyond = price !== undefined && isBeyond(w.direction, price, w.target);
  const href = `/wager/${w.id}`;

  const seatOpen = oneVOne && w.playerCount === 1;
  const creatorOnYes = w.totalYes > 0n;
  const creatorStake = creatorOnYes ? w.totalYes : w.totalNo;
  const otherSide = creatorOnYes ? "no" : "yes";

  const yesPct = pot > 0n ? Number((w.totalYes * 10_000n) / pot) / 100 : 50;
  const missing = w.totalYes === 0n ? "Yes" : w.totalNo === 0n ? "No" : null;
  const held = live ? heldSeconds(hold, w.lockTs, now) : undefined;

  let actions;
  if (live) {
    actions = (
      <Link className="b g" to={href}>
        <i className="ti ti-eye" aria-hidden="true" />
        Watch
      </Link>
    );
  } else if (oneVOne) {
    actions = seatOpen ? (
      <Link className={otherSide === "yes" ? "b" : "b y"} to={`${href}?side=${otherSide}`}>
        Take the other side · <span className="m">{formatUsdcShort(creatorStake)}</span>
      </Link>
    ) : (
      <Link className="b g" to={href}>
        View
      </Link>
    );
  } else {
    actions = (
      <>
        <Link className="b" to={`${href}?side=yes`}>
          Join Yes
        </Link>
        <Link className="b y" to={`${href}?side=no`}>
          Join No
        </Link>
      </>
    );
  }

  return (
    <article className="card">
      <div className="card-top">
        <span className="pill">{oneVOne ? "1 vs 1" : `Group · ${w.playerCount}`}</span>
        {live ? (
          <span className="pill">
            <span className="live-dot" aria-hidden="true" />
            LIVE
          </span>
        ) : (
          <span className="pill">JOINING</span>
        )}
      </div>

      <p className="card-title">
        <span className="m">{market ? market.label.replace(/ /g, "") : `Market ${w.marketId}`}</span>{" "}
        {word} <span className="m">${formatPrice(w.target)}</span>{" "}
        {market && <span className="soft">· Demo {market.kind}</span>}
      </p>

      <div>
        <div className="lbl soft">WILL IT HOLD {word.toUpperCase()}</div>
        <div className="q-target">
          <i className={`ti ti-trending-${up ? "up" : "down"}`} aria-hidden="true" />
          <span className="m">{formatPrice(w.target)}</span>
        </div>
        <p className="q-now">
          Now <span className="m b7">{price !== undefined ? formatPrice(price) : "…"}</span>
          {price !== undefined && (
            <>
              {" · "}
              {beyond ? (
                <b>beyond target</b>
              ) : (
                <>
                  needs <span className="m b7">{signedPct(distancePct(price, w.target))}</span>
                </>
              )}
            </>
          )}
        </p>
      </div>

      <div>
        <span className="pill">
          <i className="ti ti-clock" aria-hidden="true" />
          {DURATION_LABEL[w.duration] ?? ""}
        </span>
      </div>

      {seatOpen ? (
        <div className="seat">
          <span>
            <span className="m">{shortAddress(w.creator)}</span> is on{" "}
            <b>{creatorOnYes ? "Yes" : "No"}</b> with{" "}
            <span className="m b7">{formatUsdc(creatorStake)}</span> USDC.
          </span>
          <span className="pill dashed">
            <i className="ti ti-armchair" aria-hidden="true" />
            Seat open · you take {creatorOnYes ? "No" : "Yes"}
          </span>
        </div>
      ) : (
        <div className="totals">
          <div className="bar split">
            <span
              className="bar-yes"
              style={{
                width: `${yesPct}%`,
                borderRight: w.totalYes > 0n && w.totalNo > 0n ? "2px solid var(--ink)" : "0",
              }}
            />
          </div>
          <div className="totals-row">
            <span>
              <b>Yes</b> <span className="m">{formatUsdcShort(w.totalYes)}</span> ·{" "}
              <span className="m">{payoutMultiple(pot, w.totalYes)}</span>
            </span>
            <span>
              <span className="m">{formatUsdcShort(w.totalNo)}</span> <b>No</b> ·{" "}
              <span className="m">{payoutMultiple(pot, w.totalNo)}</span>
            </span>
          </div>
          {missing && !live && (
            <div className="note">
              <i className="ti ti-alert-circle" aria-hidden="true" />
              <span>No {missing} side yet. Refundable if none join.</span>
            </div>
          )}
        </div>
      )}

      {live && <HoldLine up={up} held={held} beyond={beyond} />}

      <div className="card-foot">
        <div className="foot-row">
          <span className="dim">{live ? "Deadline in" : "Locks in"}</span>
          <span className="m b7">{formatCountdown((live ? w.deadline : w.lockTs) - now)}</span>
        </div>
        <div className="actions">{actions}</div>
      </div>
    </article>
  );
}
