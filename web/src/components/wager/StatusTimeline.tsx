import type { ReactNode } from "react";
import { addresses } from "../../config/addresses";
import { addressUrl } from "../../config/links";
import { HOLD_SECONDS, JOIN_WINDOW_SECONDS, MAX_ATTEMPTS, RETRY_AFTER_SECONDS } from "../../config/markets";
import { DIRECTION, heldSeconds, type DetailPhase, type HoldInfo, type Wager } from "../../lib/status";
import { formatCountdown, formatDuration } from "../../lib/time";

type Props = { w: Wager; phase: DetailPhase; now: number; hold?: HoldInfo };

export function StatusTimeline({ w, phase, now, hold }: Props) {
  const word = w.direction === DIRECTION.Above ? "above" : "below";
  const path = phase === "refundable" ? "r" : phase === "deadline" || phase === "settledNo" ? "n" : "y";
  const cur = { open: 0, live: 2, holding: 2, settling: 3, settledYes: 4, deadline: 3, settledNo: 4, refundable: 4 }[phase];
  const joinText = `${formatDuration(JOIN_WINDOW_SECONDS)} join window · ${w.playerCount} player${w.playerCount === 1 ? "" : "s"}`;
  const missing = w.totalYes === 0n ? "Yes" : "No";
  const held = heldSeconds(hold, w.lockTs, now);

  let steps: [string, ReactNode][];
  if (path === "r") {
    steps = [
      ["Open", `${missing} side stayed empty`],
      ["Locked", "One side empty"],
      ["Holding", "Skipped"],
      ["Refundable", "Players take their stake back"],
    ];
  } else if (path === "n") {
    steps = [
      ["Open", joinText],
      ["Locked", "Joins closed"],
      ["Holding", "Never completed before the deadline"],
      ["Settled", phase === "settledNo" ? "No won · deadline passed" : "Deadline passed · waiting for finalize"],
    ];
  } else {
    steps = [
      ["Open", phase === "open" ? `Joins close in ${formatCountdown(w.lockTs - now)}` : joinText],
      ["Locked", phase === "open" ? "Holds only count after lock" : "Joins closed"],
      [
        "Holding",
        phase === "holding"
          ? `${held ?? 0}s of ${HOLD_SECONDS}s`
          : phase === "live"
            ? "Waiting for a cross"
            : phase === "settling" || phase === "settledYes"
              ? `Held ${HOLD_SECONDS}s`
              : `Price must stay ${word} target ${HOLD_SECONDS}s`,
      ],
      ["Settled", phase === "settling" ? "Settling" : phase === "settledYes" ? "Yes won" : "Yes if held · No at deadline"],
    ];
  }

  let callback: ReactNode = null;
  if (phase === "settling" && hold) {
    callback = (
      <div className="cb">
        <div>
          <span>Reactive callback</span>
          <span className="cb-strong">
            <span className="spin sm" aria-hidden="true" />
            Requested
          </span>
        </div>
        <div>
          <span>Attempt</span>
          <span className="m">
            {hold.attempts} of {MAX_ATTEMPTS}
          </span>
        </div>
        <div className="soft">
          <span>
          {hold.exhausted || hold.attempts >= MAX_ATTEMPTS
            ? "No retries left. A new crossing restarts the hold."
            : `Retries after ${RETRY_AFTER_SECONDS}s if not delivered`}
          </span>
        </div>
      </div>
    );
  } else if (phase === "settledYes") {
    callback = (
      <div className="cb">
        <div>
          <span>Settled by</span>
          <span className="cb-strong">Reactive callback</span>
        </div>
        <div>
          <a className="cb-strong" href={`${addressUrl(addresses.kred)}#events`} target="_blank" rel="noreferrer">
            View Kred's events on BaseScan
          </a>
        </div>
      </div>
    );
  } else if (phase === "settledNo") {
    callback = (
      <div className="cb">
        <div>
          <span>Settled by</span>
          <span className="cb-strong">Finalize (no callback)</span>
        </div>
      </div>
    );
  }

  return (
    <div className="card flat">
      <div className="sec-head">
        <span className="lbl">STATUS</span>
        <span className="hint-sm">Automated by Reactive</span>
      </div>
      <div>
        {steps.map(([name, sub], i) => {
          const done = i < cur;
          const isNow = i === cur;
          const last = i === steps.length - 1;
          const skip = path === "r" && i === 2;
          return (
            <div className="tl" key={name}>
              <div>
                <div className={`dot${done && !skip ? " done" : ""}${isNow ? " now" : ""}${skip ? " skip" : ""}`}>
                  {skip ? (
                    <i className="ti ti-minus" aria-hidden="true" />
                  ) : done ? (
                    <i className="ti ti-check" aria-hidden="true" />
                  ) : (
                    i + 1
                  )}
                </div>
                {!last && <div className={done ? "rail done" : "rail"} />}
              </div>
              <div className={`tl-body${last ? " last" : ""}${done || isNow ? "" : " future"}`}>
                <div className="tl-name">{name}</div>
                <div className="tl-sub">{sub}</div>
                {last && callback}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
