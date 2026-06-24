import { useState, useEffect } from 'react';
import { INSTRUMENTS } from '../data/mock';
import type { HoldingRow, Portfolio } from '../types/portfolio';

const PRESET_COLORS = [
  '#3D5CA8', '#A85C2A', '#2A7A55',
  '#6B3DA8', '#2A7A8A', '#A83D5C',
  '#7A8A2A', '#3D8AA8',
];

function genId() {
  return `pf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

const fmtCompact = (v: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    notation: 'compact', maximumFractionDigits: 1,
  }).format(v);

interface DragState {
  instrumentId:    string;
  fromPortfolioId: string | null;
}

interface Props {
  open:      boolean;
  onClose:   () => void;
  portfolios: Portfolio[];
  onChange:  (pfs: Portfolio[]) => void;
  holdings:  HoldingRow[];
}

export function PortfolioManagerModal({ open, onClose, portfolios, onChange, holdings }: Props) {
  const [local, setLocal]           = useState<Portfolio[]>(portfolios);
  const [drag, setDrag]             = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<string | 'unassigned' | null>(null);
  const [colorFor, setColorFor]     = useState<string | null>(null);
  const [searchQ, setSearchQ]       = useState('');

  // Sync local copy when the modal re-opens
  useEffect(() => { if (open) setLocal(portfolios); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const allIds      = Object.keys(INSTRUMENTS);
  const assignedIds = new Set(local.flatMap(pf => pf.instrumentIds));
  const q           = searchQ.toLowerCase();

  const unassigned = allIds.filter(id => {
    if (assignedIds.has(id)) return false;
    if (!q) return true;
    return (
      INSTRUMENTS[id].symbol.toLowerCase().includes(q) ||
      INSTRUMENTS[id].name.toLowerCase().includes(q)
    );
  });

  function mutate(updated: Portfolio[]) {
    setLocal(updated);
    onChange(updated);
  }

  function createPortfolio() {
    mutate([...local, {
      id:            genId(),
      name:          `Portfolio ${local.length + 1}`,
      color:         PRESET_COLORS[local.length % PRESET_COLORS.length],
      instrumentIds: [],
    }]);
  }

  function rename(id: string, name: string) {
    mutate(local.map(pf => pf.id === id ? { ...pf, name } : pf));
  }

  function recolor(id: string, color: string) {
    mutate(local.map(pf => pf.id === id ? { ...pf, color } : pf));
    setColorFor(null);
  }

  function deletePortfolio(id: string) {
    mutate(local.filter(pf => pf.id !== id));
  }

  function removeFromPortfolio(pfId: string, instrId: string) {
    mutate(local.map(pf =>
      pf.id === pfId ? { ...pf, instrumentIds: pf.instrumentIds.filter(x => x !== instrId) } : pf
    ));
  }

  function handleDrop(toPortfolioId: string | null) {
    if (!drag) return;
    const { instrumentId, fromPortfolioId } = drag;
    const updated = local.map(pf => {
      let ids = [...pf.instrumentIds];
      if (pf.id === fromPortfolioId)   ids = ids.filter(id => id !== instrumentId);
      if (pf.id === toPortfolioId && !ids.includes(instrumentId)) ids = [...ids, instrumentId];
      return { ...pf, instrumentIds: ids };
    });
    mutate(updated);
    setDrag(null);
    setDropTarget(null);
  }

  function holdingFor(id: string) {
    return holdings.find(h => h.instrumentId === id);
  }

  return (
    <div
      className="pf-modal-overlay"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="pf-modal" role="dialog" aria-modal="true" aria-label="Manage Portfolios">

        {/* Header */}
        <div className="pf-modal__header">
          <span className="pf-modal__title">Manage Portfolios</span>
          <button className="pf-modal__close" onClick={onClose} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M2 2L12 12M12 2L2 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </button>
        </div>

        <div className="pf-modal__body">

          {/* ── LEFT: portfolios ──────────────────────────────────────────── */}
          <div className="pf-modal__left">
            <button className="pf-new-portfolio-btn" onClick={createPortfolio}>
              <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
                <path d="M5.5 1v9M1 5.5h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
              New Portfolio
            </button>

            {local.length === 0 && (
              <p className="pf-modal__hint">
                Create a portfolio, then drag instruments into it.
              </p>
            )}

            <div className="pf-modal__folders-list">
              {local.map(pf => (
                <div
                  key={pf.id}
                  className={`pf-folder-card${dropTarget === pf.id ? ' pf-folder-card--drop' : ''}`}
                  onDragOver={e => { e.preventDefault(); setDropTarget(pf.id); }}
                  onDragLeave={e => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null);
                  }}
                  onDrop={() => handleDrop(pf.id)}
                >
                  <div className="pf-folder-card__header">
                    {/* Color picker */}
                    <div className="pf-color-wrap">
                      <button
                        className="pf-color-swatch"
                        style={{ background: pf.color }}
                        onClick={() => setColorFor(colorFor === pf.id ? null : pf.id)}
                        aria-label="Change colour"
                      />
                      {colorFor === pf.id && (
                        <div className="pf-color-menu">
                          {PRESET_COLORS.map(c => (
                            <button
                              key={c}
                              className={`pf-color-option${pf.color === c ? ' pf-color-option--on' : ''}`}
                              style={{ background: c }}
                              onClick={() => recolor(pf.id, c)}
                              aria-label={c}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    <input
                      className="pf-folder-card__name-input"
                      value={pf.name}
                      onChange={e => rename(pf.id, e.target.value)}
                      onClick={e => e.stopPropagation()}
                      aria-label="Portfolio name"
                    />

                    <button
                      className="pf-folder-card__delete"
                      onClick={() => deletePortfolio(pf.id)}
                      aria-label="Delete portfolio"
                    >
                      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                        <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                      </svg>
                    </button>
                  </div>

                  {/* Drop zone body */}
                  <div className="pf-folder-card__body">
                    {pf.instrumentIds.length === 0 ? (
                      <span className="pf-folder-card__hint">Drop instruments here</span>
                    ) : (
                      pf.instrumentIds.map(id => (
                        <div
                          key={id}
                          className="pf-assigned-chip"
                          draggable
                          onDragStart={() => setDrag({ instrumentId: id, fromPortfolioId: pf.id })}
                          onDragEnd={() => { setDrag(null); setDropTarget(null); }}
                        >
                          <span className="pf-assigned-chip__sym">
                            {INSTRUMENTS[id]?.symbol ?? id}
                          </span>
                          <button
                            className="pf-assigned-chip__remove"
                            onClick={() => removeFromPortfolio(pf.id, id)}
                            aria-label={`Remove ${INSTRUMENTS[id]?.symbol}`}
                          >×</button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pf-modal__divider" />

          {/* ── RIGHT: available instruments ─────────────────────────────── */}
          <div className="pf-modal__right">
            <div className="pf-modal__right-header">
              <span className="pf-modal__right-title">Instruments</span>
              <input
                className="pf-modal__search"
                type="text"
                placeholder="Search…"
                value={searchQ}
                onChange={e => setSearchQ(e.target.value)}
                aria-label="Search instruments"
              />
            </div>

            <div
              className={`pf-instr-list${dropTarget === 'unassigned' ? ' pf-instr-list--drop' : ''}`}
              onDragOver={e => { e.preventDefault(); setDropTarget('unassigned'); }}
              onDragLeave={e => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null);
              }}
              onDrop={() => handleDrop(null)}
            >
              {unassigned.length === 0 && !q && (
                <span className="pf-modal__hint">All instruments assigned.</span>
              )}
              {unassigned.length === 0 && q && (
                <span className="pf-modal__hint">No results for "{searchQ}".</span>
              )}
              {unassigned.map((id, idx) => {
                const instr   = INSTRUMENTS[id];
                const holding = holdingFor(id);
                const isDragging = drag?.instrumentId === id && drag.fromPortfolioId === null;
                return (
                  <div
                    key={id}
                    className={`pf-instr-row${isDragging ? ' pf-instr-row--dragging' : ''}`}
                    style={{ '--i': idx } as React.CSSProperties}
                    draggable
                    onDragStart={() => setDrag({ instrumentId: id, fromPortfolioId: null })}
                    onDragEnd={() => { setDrag(null); setDropTarget(null); }}
                  >
                    <div className="pf-instr-row__info">
                      <span className="pf-instr-row__sym">{instr?.symbol ?? id}</span>
                      <span className="pf-instr-row__name">{instr?.name}</span>
                    </div>
                    {holding ? (
                      <span className="pf-instr-row__val num">{fmtCompact(holding.marketValue)}</span>
                    ) : (
                      <span className="pf-instr-row__unowned">not held</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
