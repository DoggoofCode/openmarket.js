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
  totalValue: number;
  dayChangePct: number;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onRefresh: () => void;
  syncing: boolean;
  isLive: boolean;
  onToggleLive: () => void;
  onMenuOpen: () => void;
}

const fmtValue = (v: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(v);

function SunIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="2.8" stroke="currentColor" strokeWidth="1.4" />
      <path d="M7 1v1.2M7 11.8V13M1 7h1.2M11.8 7H13M2.93 2.93l.85.85M10.22 10.22l.85.85M10.22 3.78l.85-.85M2.93 11.07l.85-.85"
        stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M11.5 8.5A5 5 0 0 1 5.5 2.5a5.002 5.002 0 1 0 6 6z"
        stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TopBar({ label, totalValue, dayChangePct, theme, onToggleTheme, onRefresh, syncing, isLive, onToggleLive, onMenuOpen }: Props) {
  const isGain = dayChangePct >= 0;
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
        <span className="topbar__value num">{fmtValue(totalValue)}</span>
        <span className={`topbar__change num ${changeClass}`}>
          <span className="change-arrow" aria-hidden="true">{arrow}</span>
          <span>{sign}{dayChangePct.toFixed(2)}%</span>
        </span>
      </div>

      <div className="topbar__right">
        <span className="topbar__sync-label">{today}<span className="topbar__ny-time"> · {nyTime} ET</span></span>
        <button
          className="topbar__refresh"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
        >
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
        <button
          className="topbar__refresh"
          onClick={onRefresh}
          disabled={isLive}
          aria-label="Refresh portfolio data"
          title={isLive ? 'Disabled in live mode' : 'Refresh'}
        >
          <svg
            width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"
            style={syncing ? { animation: 'spin 0.8s linear infinite', transformOrigin: '50% 50%' } : undefined}
          >
            <path d="M12 7A5 5 0 1 1 7 2a5 5 0 0 1 3.5 1.5L12 2"
              stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M12 2v3.5H8.5"
              stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <button
          className={`topbar__live-btn${isLive ? ' topbar__live-btn--active' : ''}`}
          onClick={onToggleLive}
          aria-pressed={isLive}
          aria-label={isLive ? 'Switch to poll mode' : 'Switch to live stream'}
          title={isLive ? 'Currently Live; click to disconnect' : 'Go live'}
        >
          <span className="topbar__live-dot" aria-hidden="true" />
          LIVE
        </button>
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
