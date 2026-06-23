import { useState, useEffect } from 'react';
import type { Account, HoldingRow, SortKey, SortDir } from '../types/portfolio';
import type { PriceSourceInfo } from '../hooks/useLivePrices';
import { sessionLabel } from '../hooks/useLivePrices';

interface Props {
  holdings: HoldingRow[];
  accounts: Account[];
  groupByAccount: boolean;
  priceSource: PriceSourceInfo;
  onNavigateToInstrument: (instrumentId: string) => void;
}

function buildPriceTip(h: HoldingRow, src: PriceSourceInfo): string {
  let source: string;
  if (h.type === 'fixed-coupon') {
    source = 'Simulated (fixed-income)';
  } else if (src.isLive && src.streamSymbols.has(h.instrumentId)) {
    source = 'Live stream';
  } else {
    source = 'Auto-poll (30s)';
  }
  const session = h.type === 'fixed-coupon' ? '' : sessionLabel(src.marketState);
  return session ? `${source} · ${session}` : source;
}

const fmtUSD = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD',
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

const fmtEUR = new Intl.NumberFormat('de-DE', {
  style: 'currency', currency: 'EUR',
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

function fmtPrice(h: HoldingRow): string {
  const fmt = h.currency === 'EUR' ? fmtEUR : fmtUSD;
  return fmt.format(h.currentPrice);
}

function fmtQty(h: HoldingRow): string {
  if (h.type === 'fixed-coupon') {
    const face = h.quantity * 100;
    return `${h.currency === 'EUR' ? '€' : '$'}${face.toLocaleString('en-US')}`;
  }
  return h.quantity.toLocaleString('en-US');
}

function fmtValue(h: HoldingRow): string {
  const fmt = h.currency === 'EUR' ? fmtEUR : fmtUSD;
  return fmt.format(h.marketValue);
}

function fmtPct(v: number): string {
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(2)}%`;
}

function fmtPnl(h: HoldingRow): string {
  const pnl = h.marketValue - h.quantity * h.avgCostBasis;
  const fmt = h.currency === 'EUR' ? fmtEUR : fmtUSD;
  return (pnl >= 0 ? '+' : '') + fmt.format(pnl);
}

function pnlValue(h: HoldingRow): number {
  return h.marketValue - h.quantity * h.avgCostBasis;
}

const TYPE_LABEL: Record<string, string> = {
  stock: 'STK',
  etf: 'ETF',
  'fixed-coupon': 'FCN',
};

interface SortableHeaderProps {
  label: string;
  sortKey: SortKey;
  currentKey: SortKey;
  currentDir: SortDir;
  onSort: (k: SortKey) => void;
  align?: 'left' | 'right';
}

function SortableHeader({ label, sortKey, currentKey, currentDir, onSort, align = 'left' }: SortableHeaderProps) {
  const active = currentKey === sortKey;
  return (
    <th
      className={`${align === 'right' ? 'right' : ''} ${active ? 'sorted' : ''}`}
      onClick={() => onSort(sortKey)}
      scope="col"
      aria-sort={active ? (currentDir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      {label}
      <span className="sort-indicator" aria-hidden="true">
        {active ? (currentDir === 'asc' ? '↑' : '↓') : '↕'}
      </span>
    </th>
  );
}

interface ChangeProps {
  value: number;
}

function ChangeCell({ value }: ChangeProps) {
  const cls = value > 0 ? 'gain' : value < 0 ? 'loss' : 'muted';
  const arrow = value > 0 ? '▲' : value < 0 ? '▼' : '—';
  return (
    <td className="right">
      <div className={`change-cell ${cls} num`}>
        <span className="change-arrow" aria-hidden="true">{arrow}</span>
        <span>{fmtPct(value)}</span>
      </div>
    </td>
  );
}

interface HoldingRowProps {
  holding: HoldingRow;
  priceTip: string;
  onClick: () => void;
}

function HoldingTableRow({ holding: h, priceTip, onClick }: HoldingRowProps) {
  return (
    <tr
      className="holdings-table__row--clickable"
      onClick={onClick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick()}
      tabIndex={0}
      role="button"
      aria-label={`View ${h.name} detail`}
    >
      <td>
        <strong style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '0.8125rem', letterSpacing: '-0.01em' }}>
          {h.symbol}
        </strong>
      </td>
      <td style={{ color: 'var(--ink-muted)' }}>{h.name}</td>
      <td>
        <span className={`type-badge type-badge--${h.type}`} aria-label={h.type}>
          {TYPE_LABEL[h.type] ?? h.type.toUpperCase()}
        </span>
      </td>
      <td className="right num">{fmtQty(h)}</td>
      <td className="right num">
        <span className="price-source" data-tip={priceTip}>{fmtPrice(h)}</span>
      </td>
      <ChangeCell value={h.dayChangePct} />
      <ChangeCell value={h.totalReturnPct} />
      <td className="right num">
        <span className={pnlValue(h) >= 0 ? 'gain' : 'loss'}>{fmtPnl(h)}</span>
      </td>
      <td className="right num" style={{ fontWeight: 500 }}>{fmtValue(h)}</td>
    </tr>
  );
}

export function InstrumentTable({ holdings, accounts, groupByAccount, priceSource, onNavigateToInstrument }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('marketValue');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [grouped, setGrouped] = useState(groupByAccount);

  useEffect(() => { setGrouped(groupByAccount); }, [groupByAccount]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('desc'); }
  };

  const sorted = [...holdings].sort((a, b) => {
    const m = sortDir === 'asc' ? 1 : -1;
    switch (sortKey) {
      case 'symbol':      return m * a.symbol.localeCompare(b.symbol);
      case 'name':        return m * a.name.localeCompare(b.name);
      case 'type':        return m * a.type.localeCompare(b.type);
      case 'dayChange':   return m * (a.dayChangePct - b.dayChangePct);
      case 'totalReturn': return m * (a.totalReturnPct - b.totalReturnPct);
      case 'pnl':         return m * (pnlValue(a) - pnlValue(b));
      case 'marketValue': return m * (a.marketValue - b.marketValue);
      default:            return 0;
    }
  });

  const groupedByAccount = accounts.reduce<Record<string, HoldingRow[]>>((acc, acct) => {
    acc[acct.id] = sorted.filter((h) => h.accountId === acct.id);
    return acc;
  }, {});

  const headerProps = { currentKey: sortKey, currentDir: sortDir, onSort: handleSort };

  return (
    <section className="table-section" aria-label="Holdings">
      <div className="table-header">
        <span className="table-title">Holdings</span>
        <div className="table-controls">
          <div className="table-toggle" role="group" aria-label="Grouping">
            <button
              className={`table-toggle__btn ${!grouped ? 'table-toggle__btn--active' : ''}`}
              onClick={() => setGrouped(false)}
              aria-pressed={!grouped}
            >
              Flat
            </button>
            <button
              className={`table-toggle__btn ${grouped ? 'table-toggle__btn--active' : ''}`}
              onClick={() => setGrouped(true)}
              aria-pressed={grouped}
            >
              By account
            </button>
          </div>
        </div>
      </div>

      <table className="holdings-table">
        <caption style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>
          Portfolio holdings
        </caption>
        <thead>
          <tr>
            <SortableHeader label="Symbol"  sortKey="symbol"      {...headerProps} />
            <SortableHeader label="Name"    sortKey="name"        {...headerProps} />
            <SortableHeader label="Type"    sortKey="type"        {...headerProps} />
            <th scope="col" className="right">Qty / Face</th>
            <th scope="col" className="right">Price</th>
            <SortableHeader label="Day Δ"   sortKey="dayChange"   {...headerProps} align="right" />
            <SortableHeader label="Return"  sortKey="totalReturn" {...headerProps} align="right" />
            <SortableHeader label="P&amp;L"      sortKey="pnl"         {...headerProps} align="right" />
            <SortableHeader label="Value"   sortKey="marketValue" {...headerProps} align="right" />
          </tr>
        </thead>
        <tbody>
          {grouped
            ? accounts.flatMap((acct) => {
                const rows = groupedByAccount[acct.id] ?? [];
                if (rows.length === 0) return [];
                return [
                  <tr key={`group-${acct.id}`} className="group-header">
                    <td colSpan={9}>{acct.name} · {acct.institution}</td>
                  </tr>,
                  ...rows.map((h) => (
                    <HoldingTableRow key={`${h.instrumentId}-${h.accountId}`} holding={h} priceTip={buildPriceTip(h, priceSource)} onClick={() => onNavigateToInstrument(h.instrumentId)} />
                  )),
                ];
              })
            : sorted.map((h) => (
                <HoldingTableRow key={`${h.instrumentId}-${h.accountId}`} holding={h} priceTip={buildPriceTip(h, priceSource)} onClick={() => onNavigateToInstrument(h.instrumentId)} />
              ))}
        </tbody>
      </table>
    </section>
  );
}
