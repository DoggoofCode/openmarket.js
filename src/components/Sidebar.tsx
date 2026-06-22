import { useState } from 'react';
import type { Account, HoldingRow } from '../types/portfolio';

interface Props {
  accounts: Account[];
  holdings: HoldingRow[];
  selectedAccountId: string | null;
  onSelectAccount: (id: string | null) => void;
  totalValue: number;
}

const fmtCompact = (v: number) =>
  v >= 1_000_000
    ? `$${(v / 1_000_000).toFixed(2)}M`
    : v >= 1_000
    ? `$${(v / 1_000).toFixed(1)}k`
    : `$${v.toFixed(2)}`;

const fmtFull = (v: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(v);

export function Sidebar({ accounts, holdings, selectedAccountId, onSelectAccount, totalValue }: Props) {
  const [openAccounts, setOpenAccounts] = useState<Set<string>>(new Set());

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
    <aside className="sidebar">
      <div className="sidebar__logo">
        <div className="sidebar__mark" aria-hidden="true" />
        <span className="sidebar__name">openmarket</span>
      </div>

      <nav className="sidebar__nav" aria-label="Portfolio navigation">
        <button
          className={`sidebar__item ${!selectedAccountId ? 'sidebar__item--active' : ''}`}
          onClick={() => onSelectAccount(null)}
          aria-current={!selectedAccountId ? 'page' : undefined}
        >
          <span className="sidebar__dot" aria-hidden="true" />
          Overview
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
                  viewBox="0 0 14 14"
                  fill="none"
                  aria-hidden="true"
                >
                  <path d="M5 3L9 7 5 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>

              <div className={`sidebar__sub ${isOpen ? 'sidebar__sub--open' : ''}`} role="list">
                <ul>
                  {acctHoldings.map((h) => (
                    <li key={h.instrumentId} role="listitem">
                      <button className="sidebar__sub-item">
                        <span>{h.symbol}</span>
                        <span className="sidebar__sub-value">{fmtCompact(h.marketValue)}</span>
                      </button>
                    </li>
                  ))}
                  {acctHoldings.length === 0 && (
                    <li>
                      <span className="sidebar__sub-item" style={{ color: 'var(--ink-faint)' }}>
                        No holdings
                      </span>
                    </li>
                  )}
                </ul>
              </div>
            </div>
          );
        })}
      </nav>

      <footer className="sidebar__footer">
        <div className="sidebar__total-label">Total portfolio</div>
        <div className="sidebar__total-value num">{fmtFull(totalValue)}</div>
        <div className="sidebar__sync">Synced 2 min ago</div>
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
  );
}
