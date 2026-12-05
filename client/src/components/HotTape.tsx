// v1.13 Hot Tape: a static strip of the most-moved names this quarter. Not a live feed; nothing scrolls by itself.
import { ArrowDown, ArrowUp } from "lucide-react";
import { TAPE_MIN_FUNDS, tapeLabel, type TapeItem } from "@shared/tape";

export function HotTape({ items, title, onOpen, onSeeAll }: { items: TapeItem[]; title: string; onOpen: (cusip: string) => void; onSeeAll?: () => void }) {
  return (
    <section className="hot-tape" aria-labelledby="tape-h" data-testid="hot-tape">
      <div className="tape-head">
        <h2 id="tape-h">{title}</h2>
        <span data-testid="tape-count">
          {items.length ? `${items.length} name${items.length === 1 ? "" : "s"} · shares only, your thresholds` : ""}
          {onSeeAll && items.length > 0 && <button type="button" className="link-button" data-testid="tape-see-all" onClick={onSeeAll}>See all</button>}
        </span>
      </div>
      {items.length ? (
        <ol className="tape-row" data-testid="tape-row">
          {items.map((x) => (
            <li key={x.cusip}>
              <button type="button" className="tape-chip" data-testid={`tape-${x.cusip}`} title={x.company} aria-label={tapeLabel(x)} onClick={() => onOpen(x.cusip)}>
                <strong>{x.company}</strong>
                <span className="tape-nums">
                  <span className="tape-funds">{x.funds} funds</span>
                  {x.up > 0 && <span className="tape-up"><ArrowUp size={12} aria-hidden="true" />{x.up}</span>}
                  {x.down > 0 && <span className="tape-down"><ArrowDown size={12} aria-hidden="true" />{x.down}</span>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="tape-empty" data-testid="tape-empty">No security was moved by {TAPE_MIN_FUNDS} or more of these funds this quarter at your thresholds.</p>
      )}
    </section>
  );
}
