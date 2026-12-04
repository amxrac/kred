import type { PlayerData } from "../../hooks/useWager";
import { formatUsdc } from "../../lib/format";
import { MODE, SIDE, type DetailPhase, type Wager } from "../../lib/status";

export function PoolCard({ w, phase, player }: { w: Wager; phase: DetailPhase; player?: PlayerData }) {
  const pot = w.totalYes + w.totalNo;
  const yesPct = pot > 0n ? Number((w.totalYes * 10_000n) / pot) / 100 : 50;
  const seatOpen = w.mode === MODE.OneVOne && w.playerCount === 1 && phase === "open";
  const other = w.totalYes > 0n ? "No" : "Yes";
  const joined = player !== undefined && player.side !== SIDE.None;
  const meYes = player?.side === SIDE.Yes;

  return (
    <div className="card flat">
      <div className="sec-head">
        <span className="lbl">POOL</span>
        <span className="m b7">{formatUsdc(pot)} USDC</span>
      </div>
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
          <b>Yes</b> <span className="m">{formatUsdc(w.totalYes)}</span>
        </span>
        <span>
          <span className="m">{formatUsdc(w.totalNo)}</span> <b>No</b>
        </span>
      </div>
      {seatOpen && (
        <div className="notice">
          <i className="ti ti-alert-circle pink" aria-hidden="true" />
          <span>Seat open. Refundable if nobody takes {other} before lock.</span>
        </div>
      )}
      <div>
        <div className="lbl soft">
          {w.playerCount} PLAYER{w.playerCount === 1 ? "" : "S"}
        </div>
        {joined && player && (
          <div className="row">
            <span className="m b8">You</span>
            <span className="row-side">
              <span className={meYes ? "side-dot yes" : "side-dot no"} />
              <b>{meYes ? "Yes" : "No"}</b>
              <span className="m">{formatUsdc(player.stake)}</span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
