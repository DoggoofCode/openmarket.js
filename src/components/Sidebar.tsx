import { useState, useEffect, useRef } from 'react';
import type { Account, HoldingRow, AppView } from '../types/portfolio';
import type { MarketState } from '../hooks/useLivePrices';
import { INSTRUMENTS, TRADES } from '../data/mock';

const DUMMY_USER = {
  name: 'Alex Morgan',
  email: 'alex.morgan@example.com',
  plan: 'Pro',
  initials: 'AM',
};

interface Props {
  accounts: Account[];
  holdings: HoldingRow[];
  selectedAccountId: string | null;
  onSelectAccount: (id: string | null) => void;
  totalValue: number;
  view: AppView;
  onSelectView: (v: AppView) => void;
  selectedInstrumentId: string | null;
  onSelectInstrument: (id: string) => void;
  lastSync: Date | null;
  syncing: boolean;
  isLive: boolean;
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

function LogoDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  return (
    <div className="logo-dropdown" ref={ref}>
      <button
        className="sidebar__logo sidebar__logo--btn"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
      >
        <div className="sidebar__mark" aria-hidden="true" />
        <span className="sidebar__name">openmarket</span>
        <svg
          className={`logo-dropdown__caret${open ? ' logo-dropdown__caret--open' : ''}`}
          width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"
        >
          <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div className="logo-dropdown__menu" role="menu">
          {/* User identity */}
          <div className="logo-dropdown__user">
            <div className="logo-dropdown__avatar" aria-hidden="true">{DUMMY_USER.initials}</div>
            <div className="logo-dropdown__user-info">
              <span className="logo-dropdown__user-name">{DUMMY_USER.name}</span>
              <span className="logo-dropdown__user-email">{DUMMY_USER.email}</span>
            </div>
            <span className="logo-dropdown__plan-badge">{DUMMY_USER.plan}</span>
          </div>

          <div className="logo-dropdown__divider" />

          {/* Settings items */}
          <div className="logo-dropdown__section-label">Settings</div>
          {[
            { label: 'Account & Profile', icon: '○' },
            { label: 'Preferences', icon: '◈' },
            { label: 'Notifications', icon: '◎' },
            { label: 'Data & Privacy', icon: '⬡' },
            { label: 'API Keys', icon: '⌗' },
          ].map(({ label, icon }) => (
            <button key={label} className="logo-dropdown__item" role="menuitem">
              <span className="logo-dropdown__item-icon" aria-hidden="true">{icon}</span>
              {label}
            </button>
          ))}

          <div className="logo-dropdown__divider" />

          {[
            { label: 'Keyboard shortcuts', icon: '⌨' },
            { label: 'What\'s new', icon: '◈' },
          ].map(({ label, icon }) => (
            <button key={label} className="logo-dropdown__item" role="menuitem">
              <span className="logo-dropdown__item-icon" aria-hidden="true">{icon}</span>
              {label}
            </button>
          ))}

          <div className="logo-dropdown__divider" />

          <button className="logo-dropdown__item logo-dropdown__item--danger" role="menuitem">
            <span className="logo-dropdown__item-icon" aria-hidden="true">→</span>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function Sidebar({
  accounts, holdings, selectedAccountId, onSelectAccount,
  totalValue, view, onSelectView, selectedInstrumentId, onSelectInstrument,
  lastSync, syncing, isLive, streamConnected, marketState, isOpen, onClose,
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
      <LogoDropdown />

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

        {/* Instruments context: instrument list */}
        {view === 'instruments' && (
          <>
            <div className="sidebar__section-label">Instruments</div>
            {PORTFOLIO_INSTRUMENTS.map((id) => {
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
        )}
      </nav>

      {/* Footer — always visible */}
      <footer className="sidebar__footer">
        <div className="sidebar__total-label">Total portfolio</div>
        <div className="sidebar__total-value num">{fmtFull(totalValue)}</div>
        {isLive
          ? streamConnected
            ? (
              <div className="sidebar__sync sidebar__sync--live">
                <span className="sidebar__live-dot" aria-hidden="true" />
                Live
                {(marketState === 'PRE' || marketState === 'PREPRE') && (
                  <span className="sidebar__session-note">pre-market</span>
                )}
                {(marketState === 'POST' || marketState === 'POSTPOST') && (
                  <span className="sidebar__session-note">after-hours</span>
                )}
              </div>
            )
            : <div className="sidebar__sync sidebar__sync--connecting">Connecting…</div>
          : <div className="sidebar__sync">{syncLabel}</div>
        }
        <div style={{ marginTop: 'var(--s3)', display: 'flex', flexDirection: 'column', gap: 'var(--s1)' }}>
          {accounts.map((acct) => (
            <div key={acct.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.6875rem', color: 'var(--ink-faint)' }}>
              <span>{acct.institution}</span>
              <span className="num">{fmtCompact(accountTotal(acct.id))}</span>
            </div>
          ))}
        </div>
      </footer>
    </aside>
    </>
  );
}
