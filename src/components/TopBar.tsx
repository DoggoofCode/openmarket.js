interface Props {
  label: string;
  totalValue: number;
  dayChangePct: number;
}

const fmtValue = (v: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(v);

export function TopBar({ label, totalValue, dayChangePct }: Props) {
  const isGain = dayChangePct >= 0;
  const changeClass = isGain ? 'gain' : 'loss';
  const arrow = isGain ? '▲' : '▼';
  const sign = isGain ? '+' : '';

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
          <span aria-label={`${sign}${dayChangePct.toFixed(2)} percent today`}>
            {sign}{dayChangePct.toFixed(2)}%
          </span>
        </span>
      </div>

      <div className="topbar__right">
        <span className="topbar__sync-label">{today}</span>
        <button
          className="topbar__refresh"
          aria-label="Refresh portfolio data"
          title="Refresh"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path
              d="M12 7A5 5 0 1 1 7 2a5 5 0 0 1 3.5 1.5L12 2"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M12 2v3.5H8.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
    </header>
  );
}
