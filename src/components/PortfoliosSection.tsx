import { useState } from 'react';
import Folder from './Folder';
import { INSTRUMENTS } from '../data/mock';
import type { HoldingRow, Portfolio } from '../types/portfolio';

const fmtCompact = (v: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    notation: 'compact', maximumFractionDigits: 1,
  }).format(v);

const fmtFull = (v: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    minimumFractionDigits: 2,
  }).format(v);

interface Props {
  portfolios:   Portfolio[];
  holdings:     HoldingRow[];
  onOpenManager: () => void;
}

export function PortfoliosSection({ portfolios, holdings, onOpenManager }: Props) {
  const [activeId, setActiveId] = useState<string | null>(null);

  // Holdings keyed by instrumentId for O(1) lookup
  const holdingByInstrId = new Map(holdings.map(h => [h.instrumentId, h]));

  return (
    <section className="pf-section">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="pf-section__header">
        <span className="pf-section__title">Portfolios</span>

        <button
          className="pf-menu__btn"
          onClick={onOpenManager}
          aria-label="Manage portfolios"
        >
          <span className="pf-menu__bar" />
          <span className="pf-menu__bar" />
          <span className="pf-menu__bar" />
        </button>
      </div>

      {/* ── Empty state ─────────────────────────────────────────────────── */}
      {portfolios.length === 0 && (
        <div className="pf-empty">
          <span className="pf-empty__label">No portfolios yet — press the menu to create one.</span>
        </div>
      )}

      {/* ── Folder grid — layout never changes when detail opens ────────── */}
      {portfolios.length > 0 && (
        <div className="pf-grid">
          {portfolios.map(pf => {
            const pfHoldings = pf.instrumentIds
              .map(id => holdingByInstrId.get(id))
              .filter((h): h is HoldingRow => !!h);

            const totalValue = pfHoldings.reduce((s, h) => s + h.marketValue, 0);
            const isActive   = activeId === pf.id;

            const top3 = [...pfHoldings]
              .sort((a, b) => b.totalReturnPct - a.totalReturnPct)
              .slice(0, 3);

            const paperItems = top3.map(h => (
              <div key={h.instrumentId} className="pf-paper">
                <span className="pf-paper__sym">{h.symbol}</span>
                <span className={`pf-paper__ret${h.totalReturnPct >= 0 ? ' pf-paper__ret--gain' : ' pf-paper__ret--loss'}`}>
                  {h.totalReturnPct >= 0 ? '+' : ''}{h.totalReturnPct.toFixed(1)}%
                </span>
              </div>
            ));

            return (
              <div key={pf.id} className={`pf-card${isActive ? ' pf-card--active' : ''}`}>
                <div className="pf-card__folder-wrap">
                  <Folder
                    color={pf.color}
                    size={1.2}
                    items={paperItems}
                    isOpen={activeId === pf.id}
                    onToggle={isOpen => setActiveId(isOpen ? pf.id : null)}
                  />
                </div>
                <div className="pf-card__label">
                  <span className="pf-card__name">{pf.name}</span>
                  <span className="pf-card__value num">{fmtCompact(totalValue)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Detail panel — sibling to grid, full width, no layout shift ── */}
      {(() => {
        if (!activeId) return null;
        const pf = portfolios.find(p => p.id === activeId);
        if (!pf) return null;

        const pfHoldings = pf.instrumentIds
          .map(id => holdingByInstrId.get(id))
          .filter((h): h is HoldingRow => !!h);

        const totalValue = pfHoldings.reduce((s, h) => s + h.marketValue, 0);
        const dayPnl     = pfHoldings.reduce((s, h) => s + h.marketValue * (h.dayChangePct / 100), 0);

        // Also show instruments in portfolio that aren't currently held
        const unownedIds = pf.instrumentIds.filter(id => !holdingByInstrId.has(id));

        return (
          <div className="pf-detail" key={activeId}>
            <div className="pf-detail__metrics">
              <div className="pf-detail__metric">
                <span className="pf-detail__metric-label">Total value</span>
                <span className="pf-detail__metric-value num">{fmtFull(totalValue)}</span>
              </div>
              <div className="pf-detail__metric">
                <span className="pf-detail__metric-label">Day P&amp;L</span>
                <span className={`pf-detail__metric-value num${dayPnl >= 0 ? ' gain' : ' loss'}`}>
                  {dayPnl >= 0 ? '+' : ''}{fmtFull(dayPnl)}
                </span>
              </div>
              <div className="pf-detail__metric">
                <span className="pf-detail__metric-label">Holdings</span>
                <span className="pf-detail__metric-value num">{pfHoldings.length}</span>
              </div>
            </div>

            {pfHoldings.length > 0 && (
              <div className="pf-detail__holdings">
                {pfHoldings.map(h => (
                  <div key={h.instrumentId} className="pf-detail__holding">
                    <span className="pf-detail__sym">{h.symbol}</span>
                    <span className="pf-detail__hname">{h.name}</span>
                    <span className="pf-detail__mv num">{fmtFull(h.marketValue)}</span>
                    <span className={`pf-detail__ret num${h.totalReturnPct >= 0 ? ' gain' : ' loss'}`}>
                      {h.totalReturnPct >= 0 ? '+' : ''}{h.totalReturnPct.toFixed(2)}%
                    </span>
                  </div>
                ))}
                {unownedIds.map(id => (
                  <div key={id} className="pf-detail__holding">
                    <span className="pf-detail__sym">{INSTRUMENTS[id]?.symbol ?? id}</span>
                    <span className="pf-detail__hname">{INSTRUMENTS[id]?.name}</span>
                    <span className="pf-detail__mv num" style={{ color: 'var(--ink-faint)' }}>—</span>
                    <span className="pf-detail__ret num" style={{ color: 'var(--ink-faint)' }}>not held</span>
                  </div>
                ))}
              </div>
            )}

            {pfHoldings.length === 0 && pf.instrumentIds.length === 0 && (
              <p style={{ fontSize: '0.75rem', color: 'var(--ink-faint)', textAlign: 'center', padding: 'var(--s3) 0' }}>
                No instruments in this portfolio.
              </p>
            )}
          </div>
        );
      })()}
    </section>
  );
}
