import { HOLD_SECONDS } from "../../config/markets";
import type { DetailPhase } from "../../lib/status";

export function HoldBar({ phase, held, up }: { phase: DetailPhase; held?: number; up: boolean }) {
  const word = up ? "above" : "below";
  let h: number;
  let text: string;
  switch (phase) {
    case "holding":
      h = held ?? 0;
      text =
        h >= HOLD_SECONDS
          ? "Hold complete. Waiting for Reactive's next check to send the settle callback."
          : `${up ? "Above" : "Below"} target. Resets if the price moves back.`;
      break;
    case "live":
      h = 0;
      text = `Not ${word} target. The hold starts when it crosses.`;
      break;
    case "settling":
      h = HOLD_SECONDS;
      text = "Hold complete. Reactive sent the settle callback.";
      break;
    case "settledYes":
      h = HOLD_SECONDS;
      text = "Hold completed. Yes won.";
      break;
    case "deadline":
    case "settledNo":
      h = 0;
      text = "The hold never completed before the deadline.";
      break;
    default:
      return null;
  }
  const shown = Math.min(h, HOLD_SECONDS);

  return (
    <div className="f">
      <div className="hold-head">
        <span className="lbl">HOLDING {word.toUpperCase()} TARGET</span>
        <span className="m b7">
          {shown}s / {HOLD_SECONDS}s
        </span>
      </div>
      <div className="bar thick">
        <span className="bar-hold" style={{ width: `${(shown / HOLD_SECONDS) * 100}%` }} />
      </div>
      <div className="hold-text">{text}</div>
      <div className="hp-sm">Counted by KredReactive on Reactive Network.</div>
    </div>
  );
}
