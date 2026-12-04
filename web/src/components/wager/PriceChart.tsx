import { formatUnits } from "viem";
import { JOIN_WINDOW_SECONDS } from "../../config/markets";
import type { PricePoint } from "../../hooks/useFeedHistory";
import { formatPrice } from "../../lib/format";
import { DIRECTION } from "../../lib/status";

const W = 600;
const H = 180;
const PAD = 12;
const toNum = (v: bigint) => Number(formatUnits(v, 18));

export function PriceChart({
  points,
  target,
  lockTs,
  now,
  direction,
  ended,
}: {
  points: PricePoint[];
  target: bigint;
  lockTs: number;
  now: number;
  direction: number;
  ended: boolean;
}) {
  if (points.length === 0) {
    return <div className="chart-empty">Waiting for price data…</div>;
  }

  const created = lockTs - JOIN_WINDOW_SECONDS;
  let start = 0;
  points.forEach((p, i) => {
    if (p.t <= created) start = i;
  });
  const pts = points.slice(start);

  const t0 = Math.min(created, pts[0].t);
  const t1 = Math.max(now, lockTs, pts[pts.length - 1].t, t0 + 1);
  const tgt = toNum(target);
  const values = pts.map((p) => toNum(p.price)).concat(tgt);
  let yMin = Math.min(...values);
  let yMax = Math.max(...values);
  const span = yMax - yMin || Math.max(1, yMax * 0.01);
  yMin -= span * 0.15;
  yMax += span * 0.15;

  const x = (t: number) => PAD + ((Math.max(t, t0) - t0) / (t1 - t0)) * (W - 2 * PAD);
  const y = (v: number) => PAD + (1 - (v - yMin) / (yMax - yMin)) * (H - 2 * PAD);

  let d = `M ${x(pts[0].t)} ${y(toNum(pts[0].price))}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` H ${x(pts[i].t)} V ${y(toNum(pts[i].price))}`;
  }
  const endX = x(Math.min(now, t1));
  d += ` H ${endX}`;

  const lastY = y(toNum(pts[pts.length - 1].price));
  const lockX = x(lockTs);
  const ty = y(tgt);
  const up = direction === DIRECTION.Above;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Price line against the target line">
      <rect
        x={lockX}
        y={up ? PAD : ty}
        width={Math.max(0, W - PAD - lockX)}
        height={Math.max(0, up ? ty - PAD : H - PAD - ty)}
        fill="var(--fg)"
        opacity=".06"
      />
      <line x1={lockX} y1="6" x2={lockX} y2={H - 6} stroke="var(--fg)" strokeWidth="1.5" strokeDasharray="3 5" opacity=".6" />
      <text x={lockX + 6} y={H - 8} fontSize="11" fontWeight="800" fill="var(--fg)" opacity=".7" fontFamily="Schibsted Grotesk">
        LOCK
      </text>
      <line x1="0" y1={ty} x2={W} y2={ty} stroke="var(--fg)" strokeWidth="3" strokeDasharray="10 8" />
      <text x="6" y={ty - 8} fontSize="12" fontWeight="800" fill="var(--fg)" fontFamily="JetBrains Mono">
        TARGET {formatPrice(target)}
      </text>
      <path d={d} fill="none" stroke="var(--fg)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={endX} cy={lastY} r="8" fill={ended ? "var(--fg)" : "var(--pink)"} stroke="var(--fg)" strokeWidth="3" />
    </svg>
  );
}
