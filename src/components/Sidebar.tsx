import { useState, useEffect, useMemo } from 'react';
import type { Account, HoldingRow, AppView } from '../types/portfolio';
import type { MarketState } from '../hooks/useLivePrices';
import { INSTRUMENTS, TRADES } from '../data/mock';

interface Props {
  accounts: Account[];
  holdings: HoldingRow[];
  selectedAccountId: string | null;
  onSelectAccount: (id: string | null) => void;
  totalValue: number;
  view: AppView;
  onSelectView: (v: AppView) => void;
  onOpenHistory: () => void;
  selectedInstrumentId: string | null;
  onSelectInstrument: (id: string) => void;
  lastSync: Date | null;
  syncing: boolean;
  isLive: boolean;
  onToggleLive: () => void;
  onRefresh: () => void;
  streamConnected: boolean;
  marketState: MarketState;
  isOpen: boolean;
  onClose: () => void;
}

function useSyncLabel(lastSync: Date | null, syncing: boolean): string {
  const [label, setLabel] = useState('Loading…');

  useEffect(() => {
    if (syncing) { setLabel('Syncing…'); return; }
    if (!lastSync) return;

    function update() {
      const secs = Math.floor((Date.now() - lastSync!.getTime()) / 1000);
      if (secs < 3) setLabel('Syncing…');
      else if (secs < 60) setLabel(`Synced ${secs}s ago`);
      else setLabel(`Synced ${Math.floor(secs / 60)}m ago`);
    }

    update();
    const id = setInterval(update, 1_000);
    return () => clearInterval(id);
  }, [lastSync, syncing]);

  return label;
}

const fmtCompact = (v: number) =>
  v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(2)}M`
  : v >= 1_000 ? `$${(v / 1_000).toFixed(1)}k`
  : `$${v.toFixed(2)}`;

const fmtFull = (v: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(v);

function OverviewIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <rect x="7.5" y="1" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <rect x="1" y="7.5" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <rect x="7.5" y="7.5" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}


function HistoryIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
      <circle cx="6.5" cy="6.5" r="5.5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M6.5 3.5V6.5L8.5 8.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function InstrumentsIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
      <path d="M1 10L4.5 6 7 8.5 12 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// All instruments that appear in at least one trade
const PORTFOLIO_INSTRUMENTS = Object.keys(INSTRUMENTS).filter((id) =>
  TRADES.some((t) => t.instrumentId === id)
);

function Logo() {
  return (
    <div className="sidebar__logo">
      <div className="sidebar__mark" aria-hidden="true" />
      <span className="sidebar__name">openmarket</span>
    </div>
  );
}

interface InstrumentsNavProps {
  holdings: HoldingRow[];
  selectedInstrumentId: string | null;
  onSelectInstrument: (id: string) => void;
}

function InstrumentsNav({ holdings, selectedInstrumentId, onSelectInstrument }: InstrumentsNavProps) {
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
    <>
      <div className="sidebar__section-label">Instruments</div>

      <div className="sidebar__instr-search-wrap">
        <svg className="sidebar__instr-search-icon" width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
          <circle cx="4.5" cy="4.5" r="3.5" stroke="currentColor" strokeWidth="1.2"/>
          <path d="M7.5 7.5L10 10" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
        </svg>
        <input
          className="sidebar__instr-search"
          type="search"
          placeholder="Search…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search instruments"
        />
        {query && (
          <button
            className="sidebar__instr-search-clear"
            onClick={() => setQuery('')}
            aria-label="Clear"
            tabIndex={-1}
          >
            <svg width="9" height="9" viewBox="0 0 9 9" fill="none" aria-hidden="true">
              <path d="M1 1L8 8M8 1L1 8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
            </svg>
          </button>
        )}
      </div>

      {filtered.length === 0 && (
        <div className="sidebar__instr-empty faint">No match</div>
      )}

      {filtered.map((id) => {
        const instr = INSTRUMENTS[id];
        const holding = holdings.find((h) => h.instrumentId === id);
        const isSelected = selectedInstrumentId === id;
        const badgeClass = instr?.type === 'stock' ? 'type-badge--stock'
          : instr?.type === 'etf' ? 'type-badge--etf'
          : 'type-badge--fixed-coupon';
        const badgeLabel = instr?.type === 'stock' ? 'STK'
          : instr?.type === 'etf' ? 'ETF' : 'FCN';
        return (
          <button
            key={id}
            className={`sidebar__instr-item ${isSelected ? 'sidebar__instr-item--active' : ''}`}
            onClick={() => onSelectInstrument(id)}
          >
            <div className="sidebar__instr-top">
              <span className="sidebar__instr-symbol">{instr?.symbol}</span>
              <span className={`type-badge ${badgeClass}`} style={{ fontSize: '0.5625rem', padding: '1px 4px' }}>
                {badgeLabel}
              </span>
            </div>
            <div className="sidebar__instr-bottom">
              <span className="sidebar__instr-name faint">{instr?.name}</span>
              {holding && (
                <span className="sidebar__sub-value">{fmtCompact(holding.marketValue)}</span>
              )}
            </div>
          </button>
        );
      })}
    </>
  );
}

export function Sidebar({
  accounts, holdings, selectedAccountId, onSelectAccount,
  totalValue, view, onSelectView, onOpenHistory, selectedInstrumentId, onSelectInstrument,
  lastSync, syncing, isLive, onToggleLive, onRefresh, streamConnected, marketState, isOpen, onClose,
}: Props) {
  const [openAccounts, setOpenAccounts] = useState<Set<string>>(new Set());
  const syncLabel = useSyncLabel(lastSync, syncing);

  const toggleAccount = (id: string) => {
    setOpenAccounts((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const holdingsByAccount = (accountId: string) =>
    holdings.filter((h) => h.accountId === accountId);

  const accountTotal = (accountId: string) =>
    holdings.filter((h) => h.accountId === accountId).reduce((s, h) => s + h.marketValue, 0);

  return (
    <>
      {/* Mobile backdrop — tap to close */}
      {isOpen && (
        <div className="sidebar__backdrop" onClick={onClose} aria-hidden="true" />
      )}
      <aside className={`sidebar${isOpen ? ' sidebar--open' : ''}`}>
        <Logo />

        <nav className="sidebar__nav" aria-label="Portfolio navigation">
          {/* Top-level view nav */}
          <div className="sidebar__view-nav">
            {([
              ['overview', 'Overview', OverviewIcon],
              ['history', 'History', HistoryIcon],
              ['instruments', 'Instruments', InstrumentsIcon],
            ] as const).map(([v, label, Icon]) => (
              <button
                key={v}
                className={`sidebar__view-btn ${view === v ? 'sidebar__view-btn--active' : ''}`}
                onClick={() => onSelectView(v)}
                aria-current={view === v ? 'page' : undefined}
              >
                <Icon />
                {label}
              </button>
            ))}
          </div>

          {/* Overview context: accounts */}
          {view === 'overview' && (
            <>
              <button
                className={`sidebar__item ${!selectedAccountId ? 'sidebar__item--active' : ''}`}
                onClick={() => onSelectAccount(null)}
              >
                <span className="sidebar__dot" aria-hidden="true" />
                All accounts
              </button>

              <div className="sidebar__section-label">Accounts</div>

              {accounts.map((acct) => {
                const isOpen = openAccounts.has(acct.id);
                const isSelected = selectedAccountId === acct.id;
                const acctHoldings = holdingsByAccount(acct.id);
                return (
                  <div key={acct.id}>
                    <button
                      className={`sidebar__item ${isSelected ? 'sidebar__item--active' : ''}`}
                      onClick={() => {
                        onSelectAccount(isSelected ? null : acct.id);
                        toggleAccount(acct.id);
                      }}
                      aria-expanded={isOpen}
                    >
                      <span className="sidebar__dot" aria-hidden="true" />
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {acct.name}
                      </span>
                      <svg
                        className={`sidebar__chevron ${isOpen ? 'sidebar__chevron--open' : ''}`}
                        viewBox="0 0 14 14" fill="none" aria-hidden="true"
                      >
                        <path d="M5 3L9 7 5 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    <div className={`sidebar__sub ${isOpen ? 'sidebar__sub--open' : ''}`}>
                      <ul>
                        {acctHoldings.map((h) => (
                          <li key={h.instrumentId}>
                            <button className="sidebar__sub-item">
                              <span>{h.symbol}</span>
                              <span className="sidebar__sub-value">{fmtCompact(h.marketValue)}</span>
                            </button>
                          </li>
                        ))}
                        {acctHoldings.length === 0 && (
                          <li><span className="sidebar__sub-item" style={{ color: 'var(--ink-faint)' }}>No holdings</span></li>
                        )}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {/* Instruments context: searchable instrument list */}
          {view === 'instruments' && (
            <InstrumentsNav
              holdings={holdings}
              selectedInstrumentId={selectedInstrumentId}
              onSelectInstrument={onSelectInstrument}
            />
          )}
        </nav>

        {/* Footer — always visible */}
        <footer className="sidebar__footer">
          <div className="sidebar__total-label">Total portfolio</div>
          <div className="sidebar__total-value num">{fmtFull(totalValue)}</div>

          <div className="sidebar__accts">
            {accounts.map((acct) => (
              <div key={acct.id} className="sidebar__acct-row">
                <span>{acct.institution}</span>
                <span className="num">{fmtCompact(accountTotal(acct.id))}</span>
              </div>
            ))}
          </div>

          {/* Live / sync control strip */}
          <div className="sidebar__controls">
            <div className={`sidebar__status${isLive && streamConnected ? ' sidebar__status--live' : ''}`}>
              {isLive ? (
                streamConnected ? (
                  <>
                    <span className="sidebar__live-dot" aria-hidden="true" />
                    <span>
                      Live
                      {(marketState === 'PRE' || marketState === 'PREPRE') && ' · pre'}
                      {(marketState === 'POST' || marketState === 'POSTPOST') && ' · post'}
                    </span>
                  </>
                ) : (
                  <span>Connecting…</span>
                )
              ) : (
                <span>{syncLabel}</span>
              )}
            </div>
            <div className="sidebar__ctrl-btns">
              <button
                className="sidebar__ctrl-btn"
                onClick={onRefresh}
                disabled={isLive || syncing}
                aria-label="Refresh prices"
                data-tooltip="Refresh"
              >
                <svg
                  width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"
                  style={syncing ? { animation: 'spin 0.8s linear infinite', transformOrigin: '50% 50%' } : undefined}
                >
                  <path d="M12 7A5 5 0 1 1 7 2a5 5 0 0 1 3.5 1.5L12 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M12 2v3.5H8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                className={`sidebar__ctrl-btn${isLive ? ' sidebar__ctrl-btn--live' : ''}`}
                onClick={onToggleLive}
                aria-pressed={isLive}
                aria-label={isLive ? 'Disconnect live feed' : 'Connect live feed'}
                data-tooltip={isLive ? 'Disconnect' : 'Go live'}
              >
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <circle cx="6" cy="8.5" r="1.5" fill="currentColor" />
                  <path d="M3.2 5.7a4 4 0 0 1 5.6 0" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
                  <path d="M1.5 4a6.5 6.5 0 0 1 9 0" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
                </svg>
              </button>
            </div>
          </div>

          <div className="sidebar__footer-divider" />
          <button className="sidebar__settings-btn" onClick={onOpenHistory}>
            <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
              <circle cx="6.5" cy="6.5" r="5.5" stroke="currentColor" strokeWidth="1.3" />
              <path d="M6.5 3.5V6.5L8.5 8.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            History
          </button>
          <button
            className={`sidebar__settings-btn${view === 'settings' ? ' sidebar__settings-btn--active' : ''}`}
            onClick={() => onSelectView('settings')}
          >
            <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
              <circle cx="6.5" cy="6.5" r="2" stroke="currentColor" strokeWidth="1.3" />
              <path d="M6.5 1v1M6.5 11v1M1 6.5h1M11 6.5h1M2.4 2.4l.7.7M9.9 9.9l.7.7M9.9 3.1l.7-.7M2.4 10.6l.7-.7"
                stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
            Settings
          </button>
        </footer>
      </aside>
    </>
  );
}
