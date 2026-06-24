import { useState, useMemo } from 'react';
import { INSTRUMENTS, TRADES } from '../data/mock';
import type { HoldingRow } from '../types/portfolio';

const PORTFOLIO_INSTRUMENTS = Object.keys(INSTRUMENTS).filter((id) =>
  TRADES.some((t) => t.instrumentId === id)
);

interface Props {
  holdings: HoldingRow[];
  onSelect: (id: string) => void;
}

function fmtVal(v: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(v);
}

export function InstrumentPicker({ holdings, onSelect }: Props) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PORTFOLIO_INSTRUMENTS;
    return PORTFOLIO_INSTRUMENTS.filter((id) => {
      const instr = INSTRUMENTS[id];
      return (
        instr?.symbol.toLowerCase().includes(q) ||
        instr?.name.toLowerCase().includes(q)
      );
    });
  }, [query]);

  return (
    <div className="instr-picker">
      <div className="instr-picker__header">
        <h1 className="instr-picker__title">Instruments</h1>
        <p className="instr-picker__sub">Select an instrument to view details</p>
      </div>

      <div className="instr-picker__search-wrap">
        <svg className="instr-picker__search-icon" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <circle cx="5.5" cy="5.5" r="4" stroke="currentColor" strokeWidth="1.3"/>
          <path d="M9 9L12.5 12.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
        </svg>
        <input
          className="instr-picker__search"
          type="search"
          placeholder="Search by ticker or name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
          aria-label="Search instruments"
        />
        {query && (
          <button
            className="instr-picker__search-clear"
            onClick={() => setQuery('')}
            aria-label="Clear search"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 2L10 10M10 2L2 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
            </svg>
          </button>
        )}
      </div>

      <div className="instr-picker__list" role="list">
        {filtered.length === 0 && (
          <div className="instr-picker__empty faint">No instruments match "{query}"</div>
        )}
        {filtered.map((id) => {
          const instr = INSTRUMENTS[id];
          const holding = holdings.find((h) => h.instrumentId === id);
          const badgeClass = instr?.type === 'stock' ? 'type-badge--stock'
            : instr?.type === 'etf' ? 'type-badge--etf'
            : 'type-badge--fixed-coupon';
          const badgeLabel = instr?.type === 'stock' ? 'STK'
            : instr?.type === 'etf' ? 'ETF' : 'FCN';

          return (
            <button
              key={id}
              className="instr-picker__item"
              onClick={() => onSelect(id)}
              role="listitem"
            >
              <span className={`type-badge ${badgeClass}`}>{badgeLabel}</span>
              <div className="instr-picker__item-info">
                <span className="instr-picker__item-symbol">{instr?.symbol}</span>
                <span className="instr-picker__item-name faint">{instr?.name}</span>
              </div>
              {holding && (
                <div className="instr-picker__item-right">
                  <span className="instr-picker__item-value num">{fmtVal(holding.marketValue)}</span>
                  <span className={`instr-picker__item-change num ${holding.dayChangePct >= 0 ? 'gain' : 'loss'}`}>
                    {holding.dayChangePct >= 0 ? '+' : ''}{holding.dayChangePct.toFixed(2)}%
                  </span>
                </div>
              )}
              <svg className="instr-picker__arrow" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path d="M4 2L8 6L4 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}
