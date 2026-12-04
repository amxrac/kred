import { MAX_ACTIVE_PER_MARKET, type MarketId } from "../../config/markets";
import type { MarketView } from "../../hooks/useMarketPrices";
import { formatPrice } from "../../lib/format";

type Props = {
  markets: MarketView[];
  selected: MarketId | 0;
  onSelect: (id: MarketId | 0) => void;
};

export function MarketTabs({ markets, selected, onSelect }: Props) {
  return (
    <>
      <div className="sec-head">
        <span className="lbl">MARKET</span>
        {selected ? (
          <button type="button" className="link-btn" onClick={() => onSelect(0)}>
            <i className="ti ti-x" aria-hidden="true" /> Show all markets
          </button>
        ) : (
          <span className="hint-sm">Tap a market to filter</span>
        )}
      </div>
      <div className="tabs" role="group" aria-label="Filter by market">
        {markets.map((m) => {
          const on = selected === m.id;
          return (
            <button
              key={m.id}
              type="button"
              className={on ? "tab on" : "tab"}
              aria-pressed={on}
              onClick={() => onSelect(on ? 0 : m.id)}
            >
              <span className="tab-row">
                <span className="m">{m.label}</span>
                <span className="dim">Demo {m.kind}</span>
              </span>
              <span className="m tab-price">
                {m.price !== undefined ? formatPrice(m.price) : "…"}
              </span>
              <span className="tab-open">
                {m.activeCount ?? "…"}/{MAX_ACTIVE_PER_MARKET} open
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
