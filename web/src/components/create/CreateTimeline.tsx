import type { ReactNode } from "react";
import { DURATION_SECONDS, HOLD_SECONDS, JOIN_WINDOW_SECONDS } from "../../config/markets";
import type { MarketView } from "../../hooks/useMarketPrices";
import { formatPrice } from "../../lib/format";
import { DIRECTION, MODE } from "../../lib/status";
import { formatDuration } from "../../lib/time";

function Step({
  n,
  title,
  when,
  last = false,
  children,
}: {
  n: number;
  title: string;
  when: string;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="tl">
      <div>
        <div className="dot">{n}</div>
        {!last && <div className="rail" />}
      </div>
      <div className={last ? "tl-body last" : "tl-body"}>
        <div className="tl-title">
          <span>{title}</span>
          <span className="m tl-when">{when}</span>
        </div>
        <div className="tl-text">{children}</div>
      </div>
    </div>
  );
}

type Props = {
  market: MarketView;
  direction: number;
  target?: bigint;
  durationIndex: number;
  mode: number;
};

export function CreateTimeline({ direction, target, durationIndex, mode }: Props) {
  const word = direction === DIRECTION.Above ? "above" : "below";
  const end = JOIN_WINDOW_SECONDS + DURATION_SECONDS[durationIndex];
  const hasTarget = target !== undefined && target > 0n;

  return (
    <div className="card plain">
      <div className="sec-head">
        <span className="lbl">HOW THIS WAGER RUNS</span>
        <span className="hint-sm">Automated by Reactive</span>
      </div>
      <Step n={1} title="Join window" when={`now → ${formatDuration(JOIN_WINDOW_SECONDS)}`}>
        {mode === MODE.OneVOne
          ? "One opponent can take the other side."
          : "Anyone can join either side or add stake."}
      </Step>
      <Step n={2} title="Lock" when={`+${formatDuration(JOIN_WINDOW_SECONDS)}`}>
        No more joins. Only time held after this point counts.
      </Step>
      <Step n={3} title="Hold" when="until deadline">
        Yes wins once the price stays {word}{" "}
        {hasTarget ? <span className="m">{formatPrice(target)}</span> : "the target"} for{" "}
        <span className="m">{HOLD_SECONDS}s</span> straight.
        <div className="bar thin tl-bar">
          <span style={{ width: 0 }} />
        </div>
        <div className="tl-bar-row">
          <span>Holding bar fills here when live</span>
          <span className="m">0s / {HOLD_SECONDS}s</span>
        </div>
      </Step>
      <Step n={4} title="Result" when={`+${formatDuration(end)}`} last>
        <b>Yes</b> if the hold completes. <b>No</b> at the deadline otherwise. <b>Refund</b> if
        one side is empty.
      </Step>
    </div>
  );
}
