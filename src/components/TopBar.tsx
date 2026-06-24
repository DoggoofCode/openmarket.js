import { useState, useEffect } from 'react';

function useNYTime() {
  const fmt = () =>
    new Date().toLocaleTimeString('en-US', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  const [time, setTime] = useState(fmt);
  useEffect(() => {
    const id = setInterval(() => setTime(fmt()), 1000);
    return () => clearInterval(id);
  }, []);
  return time;
}

interface Props {
  label: string;
  totalValue: number | null;
  dayChangePct: number | null;
  onMenuOpen: () => void;
}

const fmtValue = (v: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(v);

export function TopBar({ label, totalValue, dayChangePct, onMenuOpen }: Props) {
  const isGain = (dayChangePct ?? 0) >= 0;
  const changeClass = isGain ? 'gain' : 'loss';
  const arrow = isGain ? '▲' : '▼';
  const sign = isGain ? '+' : '';

  const nyTime = useNYTime();
  const today = new Date().toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  });

  return (
    <header className="topbar" role="banner">
      <div className="topbar__left">
        <span className="topbar__label">{label}</span>
        {totalValue !== null && (
          <span className="topbar__value num">{fmtValue(totalValue)}</span>
        )}
        {dayChangePct !== null && (
          <span className={`topbar__change num ${changeClass}`}>
            <span className="change-arrow" aria-hidden="true">{arrow}</span>
            <span>{sign}{dayChangePct.toFixed(2)}%</span>
          </span>
        )}
      </div>

      <div className="topbar__right">
        <span className="topbar__sync-label">
          {today}<span className="topbar__ny-time"> · {nyTime} ET</span>
        </span>
        <button
          className="topbar__menu-btn"
          onClick={onMenuOpen}
          aria-label="Open navigation menu"
          aria-haspopup="true"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </header>
  );
}
