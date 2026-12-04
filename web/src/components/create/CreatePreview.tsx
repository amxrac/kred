import type { MarketView } from "../../hooks/useMarketPrices";
import { formatPrice, formatUsdc, formatUsdcShort, shortAddress } from "../../lib/format";
import {
  DIRECTION,
  DURATION_LABEL,
  MODE,
  SIDE,
} from "../../lib/status";

type Props = {
  market: MarketView;
  direction: number;
  target?: bigint;
  durationIndex: number;
  mode: number;
  side: number;
  stake?: bigint;
  inviteSpecific: boolean;
  invitee: string;
};

export function CreatePreview(p: Props) {
  const up = p.direction === DIRECTION.Above;
  const word = up ? "above" : "below";
  const oneVOne = p.mode === MODE.OneVOne;
  const yes = p.side === SIDE.Yes;
  const price = p.market.price;
  const target = p.target !== undefined && p.target > 0n ? p.target : undefined;

  return (
    <div className="card">
      <div className="card-top">
        <span className="pill">{oneVOne ? "1 vs 1" : "Group · 1"}</span>
      </div>

      <div>
        <div className="lbl soft">
          {p.market.label.replace(/ /g, "")} · WILL IT HOLD {word.toUpperCase()}
        </div>
        <div className="q-target">
          <i className={`ti ti-trending-${up ? "up" : "down"}`} aria-hidden="true" />
          <span className="m">{target !== undefined ? formatPrice(target) : "—"}</span>
        </div>
        <p className="q-now">
          Now <span className="m b7">{price !== undefined ? formatPrice(price) : "…"}</span>
        </p>
      </div>

      <div>
        <span className="pill">
          <i className="ti ti-clock" aria-hidden="true" />
          {DURATION_LABEL[p.durationIndex]}
        </span>
      </div>

      {oneVOne ? (
        <div className="seat">
          <span>
            You are on <b>{yes ? "Yes" : "No"}</b> with{" "}
            <span className="m b7">{p.stake !== undefined ? formatUsdc(p.stake) : "—"}</span> USDC.
          </span>
          <span className="pill dashed">
            <i className={`ti ti-${p.inviteSpecific ? "lock" : "armchair"}`} aria-hidden="true" />
            {p.inviteSpecific
              ? `Waiting for ${p.invitee.trim().length > 10 ? shortAddress(p.invitee.trim()) : "0x…"}`
              : "Seat open"}
          </span>
        </div>
      ) : (
        <div className="totals">
          <div className="bar split">
            <span className="bar-yes" style={{ width: yes ? "100%" : "0%" }} />
          </div>
          <div className="totals-row">
            <span>
              <b>Yes</b> <span className="m">{yes && p.stake !== undefined ? formatUsdcShort(p.stake) : "0"}</span> USDC
            </span>
            <span>
              <span className="m">{!yes && p.stake !== undefined ? formatUsdcShort(p.stake) : "0"}</span> USDC <b>No</b>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
