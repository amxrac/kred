import { Link } from "react-router";

export type StatusFilter = "all" | "joining" | "live";
export type ModeFilter = "all" | "1v1" | "group";

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  counts,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  counts?: Partial<Record<T, number>>;
}) {
  return (
    <div className="seg-wrap">
      <span className="lbl">{label}</span>
      <div className="seg" role="radiogroup" aria-label={`Filter by ${label.toLowerCase()}`}>
        {options.map(([v, text]) => {
          const on = value === v;
          const n = counts?.[v];
          return (
            <button
              key={v}
              type="button"
              className={on ? "sg on" : "sg"}
              role="radio"
              aria-checked={on}
              onClick={() => onChange(v)}
            >
              {text}
              {n ? <span className="m count">{n}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Props = {
  status: StatusFilter;
  mode: ModeFilter;
  counts: Record<StatusFilter, number>;
  onStatus: (s: StatusFilter) => void;
  onMode: (m: ModeFilter) => void;
};

export function Filters({ status, mode, counts, onStatus, onMode }: Props) {
  return (
    <div className="flt">
      <Segmented
        label="STATUS"
        value={status}
        onChange={onStatus}
        counts={counts}
        options={[
          ["all", "All"],
          ["joining", "Joining"],
          ["live", "Live"],
        ]}
      />
      <Segmented
        label="MODE"
        value={mode}
        onChange={onMode}
        options={[
          ["all", "All"],
          ["1v1", "1 vs 1"],
          ["group", "Group"],
        ]}
      />
      <Link className="b dn create-btn" to="/create">
        <i className="ti ti-plus" aria-hidden="true" />
        Create wager
      </Link>
    </div>
  );
}
