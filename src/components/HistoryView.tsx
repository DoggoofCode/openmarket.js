import { format } from 'date-fns';
import { TRADES, INSTRUMENTS, ACCOUNTS } from '../data/mock';
import type { TradeEvent, Instrument, Account } from '../types/portfolio';

// ─── Types ────────────────────────────────────────────────────────────────────

interface EnrichedTrade extends TradeEvent {
  instr: Instrument | undefined;
  account: Account | undefined;
  totalValue: number;
  pnl?: number;
  pnlPct?: number;
  avgCostAtSell?: number;
  showYear: boolean;
}

// ─── P&L enrichment ───────────────────────────────────────────────────────────

function computeEnrichedTrades(): EnrichedTrade[] {
  const sorted = [...TRADES].sort((a, b) => a.date.localeCompare(b.date));
  const runningCost: Record<string, { totalCost: number; totalQty: number }> = {};
  const enriched: Array<Omit<EnrichedTrade, 'showYear'>> = [];

  for (const trade of sorted) {
    const instr = INSTRUMENTS[trade.instrumentId];
    const account = ACCOUNTS.find((a) => a.id === trade.accountId);
    const totalValue = trade.quantity * trade.price;
    let pnl: number | undefined;
    let pnlPct: number | undefined;
    let avgCostAtSell: number | undefined;

    if (trade.type === 'buy') {
      const prev = runningCost[trade.instrumentId] ?? { totalCost: 0, totalQty: 0 };
      runningCost[trade.instrumentId] = {
        totalCost: prev.totalCost + totalValue,
        totalQty: prev.totalQty + trade.quantity,
      };
    } else {
      const prev = runningCost[trade.instrumentId] ?? { totalCost: 0, totalQty: 0 };
      avgCostAtSell = prev.totalQty > 0 ? prev.totalCost / prev.totalQty : 0;
      pnl = (trade.price - avgCostAtSell) * trade.quantity;
      pnlPct = avgCostAtSell > 0 ? ((trade.price - avgCostAtSell) / avgCostAtSell) * 100 : 0;
      runningCost[trade.instrumentId] = {
        totalCost: Math.max(0, prev.totalCost - avgCostAtSell * trade.quantity),
        totalQty: Math.max(0, prev.totalQty - trade.quantity),
      };
    }

    enriched.push({ ...trade, instr, account, totalValue, pnl, pnlPct, avgCostAtSell });
  }

  const newestFirst = enriched.reverse();
  return newestFirst.map((t, i) => ({
    ...t,
    showYear: i === 0 || t.date.slice(0, 4) !== newestFirst[i - 1].date.slice(0, 4),
  }));
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function timeAgo(dateStr: string): string {
  const days = Math.floor((Date.now() - new Date(dateStr + 'T00:00:00Z').getTime()) / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

function fmtMoney(v: number, currency: string) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency,
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(v);
}

function fmtQty(n: number) {
  return n.toLocaleString('en-US');
}

// ─── Trade card ───────────────────────────────────────────────────────────────

const ACCT_TYPE: Record<string, string> = { brokerage: 'Brokerage', isa: 'ISA', pension: 'Pension' };

function TradeCard({ trade }: { trade: EnrichedTrade }) {
  const isFCN = trade.instr?.type === 'fixed-coupon';
  const currency = trade.instr?.currency ?? 'USD';
  const fmt = (v: number) => fmtMoney(v, currency);

  const badgeClass = trade.instr?.type === 'stock'       ? 'type-badge--stock'
    : trade.instr?.type === 'etf'          ? 'type-badge--etf'
    : 'type-badge--fixed-coupon';
  const badgeLabel = trade.instr?.type === 'stock' ? 'STK'
    : trade.instr?.type === 'etf' ? 'ETF' : 'FCN';

  const qtyMeta = isFCN
    ? `${fmt(trade.quantity * 100)} face · ${trade.price.toFixed(2)} / 100`
    : `${fmtQty(trade.quantity)} shares · ${fmt(trade.price)} / sh`;

  const provider = trade.account
    ? `${trade.account.institution} · ${ACCT_TYPE[trade.account.type] ?? trade.account.type}`
    : trade.accountId;

  return (
    <div className="tl-card">
      {/* Primary row: instrument identity + total amount */}
      <div className="tl-card__primary">
        <div className="tl-card__ident">
          <span className={`type-badge ${badgeClass}`}>{badgeLabel}</span>
          <span className="tl-card__name">{trade.instr?.name ?? trade.instrumentId}</span>
        </div>
        <span className="tl-card__total num">{fmt(trade.totalValue)}</span>
      </div>

      {/* Secondary row: trade details + P&L chip */}
      <div className="tl-card__secondary">
        <span className="tl-card__meta">
          {qtyMeta}
          <span className="tl-card__sep" aria-hidden="true">·</span>
          {provider}
        </span>
        {trade.pnl !== undefined && trade.pnlPct !== undefined && (
          <span
            className={`tl-pnl-chip num ${trade.pnl >= 0 ? 'tl-pnl-chip--gain' : 'tl-pnl-chip--loss'}`}
            title={`Avg cost ${fmt(trade.avgCostAtSell ?? 0)}`}
          >
            {trade.pnl >= 0 ? '+' : '−'}{fmt(Math.abs(trade.pnl))}
            <span className="tl-pnl-chip__pct">
              {trade.pnlPct >= 0 ? '+' : ''}{trade.pnlPct.toFixed(1)}%
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Dot icons ────────────────────────────────────────────────────────────────

function BuyIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path d="M5 9V1M2 4l3-3 3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SellIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path d="M5 1v8M2 6l3 3 3-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ─── Main view ────────────────────────────────────────────────────────────────

export function HistoryView() {
  const trades = computeEnrichedTrades();

  return (
    <div className="history-timeline">
      <div className="view-header">
        <h2 className="view-title">Trade History</h2>
        <span className="view-subtitle">{trades.length} transactions</span>
      </div>

      <div className="tl-track">
        {trades.map((trade, i) => {
          const isFCN = trade.instr?.type === 'fixed-coupon';
          const symbol = trade.instr?.symbol ?? trade.instrumentId;
          const isBuy = trade.type === 'buy';
          const isLast = i === trades.length - 1;

          const qtyText = isFCN
            ? fmtMoney(trade.quantity * 100, trade.instr?.currency ?? 'USD')
            : fmtQty(trade.quantity);

          return (
            <div key={trade.id}>
              {trade.showYear && (
                <div className="tl-year" aria-label={`Trades from ${trade.date.slice(0, 4)}`}>
                  <span className="tl-year__label">{trade.date.slice(0, 4)}</span>
                </div>
              )}

              <article
                className={`tl-node${isLast ? ' tl-node--last' : ''}`}
                style={{ animationDelay: `${i * 30}ms` }}
              >
                <div
                  className={`tl-node__dot tl-node__dot--${trade.type}`}
                  aria-label={isBuy ? 'Buy' : 'Sell'}
                >
                  {isBuy ? <BuyIcon /> : <SellIcon />}
                </div>

                <div className="tl-node__content">
                  <header className="tl-node__header">
                    <p className="tl-node__title">
                      <span className="tl-node__verb">{isBuy ? 'Bought' : 'Sold'}</span>
                      {' '}
                      <span className="tl-node__qty num">{qtyText}</span>
                      {' '}
                      <span className="tl-node__sym">{symbol}</span>
                    </p>
                    <p className="tl-node__meta">
                      <time dateTime={trade.date} className="num">
                        {format(new Date(trade.date + 'T00:00:00Z'), 'd MMM yyyy')}
                      </time>
                      <span className="tl-node__ago faint"> · {timeAgo(trade.date)}</span>
                    </p>
                  </header>

                  <TradeCard trade={trade} />
                </div>
              </article>
            </div>
          );
        })}
      </div>
    </div>
  );
}
