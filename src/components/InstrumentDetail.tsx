import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceDot,
} from 'recharts';
import { INSTRUMENTS, TRADES, PRICE_HISTORIES, ACCOUNTS } from '../data/mock';
import { MOCK_NEWS } from '../data/mockNews';
import type { NewsItem } from '../data/mockNews';
import { useInstrumentNews } from '../hooks/useInstrumentNews';

// ─── Hooks ────────────────────────────────────────────────────────────────────

interface PricePoint { ts: number; price: number; }

function useInstrumentHistory(instrumentId: string) {
  const [data, setData] = useState<PricePoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [fromCache, setFromCache] = useState(false);

  useEffect(() => {
    const instr = INSTRUMENTS[instrumentId];
    setData([]);
    setLoading(true);
    setFromCache(false);

    if (instr?.type === 'fixed-coupon') {
      const priceMap = PRICE_HISTORIES[instrumentId];
      if (priceMap) {
        setData(
          Array.from(priceMap.entries())
            .map(([date, price]) => ({ ts: new Date(date + 'T00:00:00Z').getTime(), price }))
            .sort((a, b) => a.ts - b.ts)
        );
        setFromCache(true);
      }
      setLoading(false);
      return;
    }

    const firstBuy = [...TRADES]
      .filter((t) => t.instrumentId === instrumentId && t.type === 'buy')
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    const period1 = firstBuy?.date ?? '2020-01-01';

    fetch(`/api/history/${encodeURIComponent(instr?.symbol ?? instrumentId)}?period1=${period1}`)
      .then((r) => r.json())
      .then((res) => {
        if (res.error) throw new Error(res.error);
        setData(
          (res.quotes as Array<{ date: string; close: number }>).map((q) => ({
            ts: new Date(q.date + 'T00:00:00Z').getTime(),
            price: q.close,
          }))
        );
      })
      .catch(() => {
        // Fall back to mock GBM data
        const priceMap = PRICE_HISTORIES[instrumentId];
        if (priceMap) {
          setData(
            Array.from(priceMap.entries())
              .map(([date, price]) => ({ ts: new Date(date + 'T00:00:00Z').getTime(), price }))
              .sort((a, b) => a.ts - b.ts)
          );
          setFromCache(true);
        }
      })
      .finally(() => setLoading(false));
  }, [instrumentId]);

  return { data, loading, fromCache };
}

interface QuoteData {
  regularMarketPrice?: number;
  regularMarketChangePercent?: number;
  marketCap?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  averageVolume?: number;
  trailingPE?: number;
}

function useQuote(symbol: string, skip: boolean) {
  const [quote, setQuote] = useState<QuoteData | null>(null);
  useEffect(() => {
    if (skip) return;
    fetch(`/api/quote/${encodeURIComponent(symbol)}`)
      .then((r) => r.json())
      .then((d) => setQuote(d))
      .catch(() => {});
  }, [symbol, skip]);
  return quote;
}

// ─── Formatters ───────────────────────────────────────────────────────────────

function fmtPrice(v: number, currency: string) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency,
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(v);
}

function fmtCompact(v: number) {
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  return `$${v.toLocaleString('en-US')}`;
}

function fmtVol(v: number) {
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  return v.toLocaleString('en-US');
}

function timeAgo(ms: number): string {
  const secs = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (secs < 60)    return 'just now';
  if (secs < 3600)  return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

const SOURCE_LABEL: Record<string, string> = {
  finnhub: 'Finnhub',
  newsapi: 'NewsAPI.org',
  mock:    'Mock data',
};

function NewsRow({ item }: { item: NewsItem }) {
  const inner = (
    <>
      <div className="news-item__content">
        <span className="news-item__publisher">{item.publisher}</span>
        <span className="news-item__headline">{item.title}</span>
        {item.summary && <span className="news-item__summary">{item.summary}</span>}
      </div>
      <span className="news-item__time">{timeAgo(item.publishedAt)}</span>
      {item.dataSource && (
        <span
          className="news-item__source-badge"
          aria-label={`Source: ${SOURCE_LABEL[item.dataSource] ?? item.dataSource}`}
          data-label={SOURCE_LABEL[item.dataSource] ?? item.dataSource}
        >
          <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
            <rect x="0.5" y="0.5" width="14" height="14" rx="2.5" stroke="currentColor" strokeWidth="1"/>
            <text x="7.5" y="11.5" textAnchor="middle" fontSize="10" fill="currentColor" fontFamily="serif" fontStyle="italic">i</text>
          </svg>
        </span>
      )}
    </>
  );

  if (item.articleId) {
    return <Link className="news-item" to={`/article/${item.articleId}`}>{inner}</Link>;
  }
  return <a className="news-item" href={item.link} target="_blank" rel="noopener noreferrer">{inner}</a>;
}

function fmtYAxis(v: number) {
  if (v >= 1000) return `$${(v / 1000).toFixed(0)}k`;
  return `$${v}`;
}

function tickFmt(ts: number) {
  const d = new Date(ts);
  return format(d, 'MMM yy');
}

function getAxisTicks(minTs: number, maxTs: number): number[] {
  const span = maxTs - minTs;
  const DAY = 86400000;
  const count = span > 365 * DAY * 2 ? 5 : 4;
  const step = (maxTs - minTs) / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round(minTs + i * step));
}

function priceAt(data: PricePoint[], ts: number): number | null {
  if (!data.length) return null;
  let closest = data[0];
  let minDiff = Infinity;
  for (const p of data) {
    const d = Math.abs(p.ts - ts);
    if (d < minDiff) { minDiff = d; closest = p; }
  }
  return closest.price;
}

const prefersReducedMotion =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ─── Tooltip ──────────────────────────────────────────────────────────────────

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ value?: number }>;
  label?: number;
  currency: string;
  trades: Array<{ date: string; type: 'buy' | 'sell'; quantity: number; price: number }>;
}

function InstrTooltip({ active, payload, label, currency, trades }: TooltipProps) {
  if (!active || !payload?.length || !label) return null;
  const price = payload[0]?.value;
  if (price === undefined) return null;
  const dateStr = new Date(label).toISOString().slice(0, 10);
  const dayTrades = trades.filter((t) => t.date === dateStr);
  return (
    <div className="chart-tooltip" role="tooltip">
      <div className="chart-tooltip__date">{format(new Date(label), 'd MMM yyyy')}</div>
      <div className="chart-tooltip__value num">{fmtPrice(price, currency)}</div>
      {dayTrades.map((t, i) => (
        <div key={i} className="chart-tooltip__trade">
          <span className={t.type === 'buy' ? 'gain' : 'loss'}>{t.type === 'buy' ? '▲' : '▼'}</span>{' '}
          {t.type === 'buy' ? 'Buy' : 'Sell'} × {t.quantity.toLocaleString('en-US')} @ {fmtPrice(t.price, currency)}
        </div>
      ))}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface Props {
  instrumentId: string;
}

export function InstrumentDetail({ instrumentId }: Props) {
  const instr = INSTRUMENTS[instrumentId];
  const isFCN = instr?.type === 'fixed-coupon';
  const isEUR = instr?.currency === 'EUR';
  const currency = instr?.currency ?? 'USD';

  const { data, loading, fromCache } = useInstrumentHistory(instrumentId);
  const quote = useQuote(instr?.symbol ?? instrumentId, isFCN);
  const { news: liveNews, loading: newsLoading } = useInstrumentNews(instr?.symbol, isFCN);
  const [visibleCount, setVisibleCount] = useState(8);
  useEffect(() => { setVisibleCount(8); }, [instrumentId]);

  const instrTrades = TRADES
    .filter((t) => t.instrumentId === instrumentId)
    .sort((a, b) => b.date.localeCompare(a.date));

  // Position (net quantity + VWAP cost)
  let totalQty = 0, totalCost = 0;
  for (const t of instrTrades) {
    if (t.type === 'buy') { totalCost += t.quantity * t.price; totalQty += t.quantity; }
    else { totalQty -= t.quantity; }
  }
  const avgCost = totalQty > 0 ? totalCost / instrTrades.filter(t => t.type === 'buy').reduce((s, t) => s + t.quantity, 0) : 0;

  const currentPrice = quote?.regularMarketPrice
    ?? (data.length > 0 ? data[data.length - 1].price : 0);
  const marketValue = totalQty * currentPrice;
  const totalReturn = avgCost > 0 ? ((currentPrice - avgCost) / avgCost) * 100 : 0;

  // Chart markers
  const markers = instrTrades.map((t) => {
    const ts = new Date(t.date + 'T00:00:00Z').getTime();
    const price = priceAt(data, ts);
    return { ...t, ts, chartPrice: price };
  }).filter((m) => m.chartPrice !== null);

  const minTs = data[0]?.ts ?? 0;
  const maxTs = data[data.length - 1]?.ts ?? 0;
  const axisTicks = data.length > 1 ? getAxisTicks(minTs, maxTs) : [];

  const typeBadgeClass = instr?.type === 'stock' ? 'type-badge--stock'
    : instr?.type === 'etf' ? 'type-badge--etf'
    : 'type-badge--fixed-coupon';
  const typeBadgeLabel = instr?.type === 'stock' ? 'STK'
    : instr?.type === 'etf' ? 'ETF' : 'FCN';

  return (
    <div className="instrument-detail">

      {/* Header */}
      <div className="instr-header">
        <div className="instr-header__left">
          <div className="instr-header__top">
            <span className={`type-badge ${typeBadgeClass}`}>{typeBadgeLabel}</span>
            <span className="instr-symbol">{instr?.symbol}</span>
            <span className="instr-name muted">{instr?.name}</span>
          </div>
          {instr?.exchange && (
            <div className="instr-meta faint">{instr.exchange} · {currency}</div>
          )}
          {isFCN && (
            <div className="instr-meta faint">
              {isEUR ? 'EUR · ' : 'USD · '}
              Coupon {instr.couponRate}% p.a. · Matures {instr.maturityDate ? format(new Date(instr.maturityDate), 'MMM yyyy') : '—'}
            </div>
          )}
        </div>
        <div className="instr-header__right">
          <div className="instr-price num">
            {isFCN
              ? `${currentPrice.toFixed(2)} / 100`
              : fmtPrice(currentPrice, currency)}
          </div>
          <div className={`instr-return num ${totalReturn >= 0 ? 'gain' : 'loss'}`}>
            {(() => {
              const pnl = marketValue - totalQty * avgCost;
              const arrow = totalReturn >= 0 ? '▲' : '▼';
              return `${arrow} ${fmtPrice(Math.abs(pnl), currency)} / ${Math.abs(totalReturn).toFixed(2)}% total return`;
            })()}
          </div>
          {fromCache && !isFCN && (
            <div className="instr-data-note faint">simulated data · API unavailable</div>
          )}
        </div>
      </div>

      {/* Stats + Chart row */}
      <div className="instr-body">
        {/* Stats panel */}
        <div className="instr-stats">
          <div className="instr-stats__group">
            <div className="stat-row">
              <span className="stat-label faint">Holdings</span>
              <span className="stat-value num">
                {isFCN
                  ? fmtPrice(totalQty * 100, currency)
                  : `${totalQty.toLocaleString('en-US')} shares`}
              </span>
            </div>
            <div className="stat-row">
              <span className="stat-label faint">Avg cost</span>
              <span className="stat-value num">
                {isFCN ? `${avgCost.toFixed(2)} / 100` : fmtPrice(avgCost, currency)}
              </span>
            </div>
            <div className="stat-row">
              <span className="stat-label faint">Mkt value</span>
              <span className="stat-value num">{fmtPrice(marketValue, currency)}</span>
            </div>
          </div>

          {!isFCN && quote && (
            <div className="instr-stats__group">
              {quote.marketCap !== undefined && (
                <div className="stat-row">
                  <span className="stat-label faint">Mkt cap</span>
                  <span className="stat-value num">{fmtCompact(quote.marketCap!)}</span>
                </div>
              )}
              {quote.trailingPE !== undefined && (
                <div className="stat-row">
                  <span className="stat-label faint">P/E</span>
                  <span className="stat-value num">{quote.trailingPE!.toFixed(1)}×</span>
                </div>
              )}
              {quote.fiftyTwoWeekHigh !== undefined && (
                <div className="stat-row">
                  <span className="stat-label faint">52w high</span>
                  <span className="stat-value num">{fmtPrice(quote.fiftyTwoWeekHigh!, currency)}</span>
                </div>
              )}
              {quote.fiftyTwoWeekLow !== undefined && (
                <div className="stat-row">
                  <span className="stat-label faint">52w low</span>
                  <span className="stat-value num">{fmtPrice(quote.fiftyTwoWeekLow!, currency)}</span>
                </div>
              )}
              {quote.averageVolume !== undefined && (
                <div className="stat-row">
                  <span className="stat-label faint">Avg vol</span>
                  <span className="stat-value num">{fmtVol(quote.averageVolume!)}</span>
                </div>
              )}
            </div>
          )}

          {isFCN && (
            <div className="instr-stats__group">
              <div className="stat-row">
                <span className="stat-label faint">Coupon</span>
                <span className="stat-value num">{instr?.couponRate}% p.a.</span>
              </div>
              <div className="stat-row">
                <span className="stat-label faint">Maturity</span>
                <span className="stat-value num">
                  {instr?.maturityDate ? format(new Date(instr.maturityDate), 'd MMM yyyy') : '—'}
                </span>
              </div>
              <div className="stat-row">
                <span className="stat-label faint">Face value</span>
                <span className="stat-value num">{fmtPrice(totalQty * 100, currency)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Chart */}
        <div className="instr-chart-wrap">
          {loading ? (
            <div className="instr-loading faint">Loading price history…</div>
          ) : data.length === 0 ? (
            <div className="instr-loading faint">No price data available</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="instrGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-line)" stopOpacity={0.14} />
                    <stop offset="100%" stopColor="var(--chart-line)" stopOpacity={0} />
                  </linearGradient>
                </defs>

                <CartesianGrid strokeDasharray="2 4" stroke="var(--chart-grid)" vertical={false} />

                <XAxis
                  dataKey="ts"
                  type="number"
                  scale="time"
                  domain={['dataMin', 'dataMax']}
                  ticks={axisTicks}
                  tickFormatter={tickFmt}
                  tick={{ fill: 'var(--ink-faint)', fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
                  axisLine={{ stroke: 'var(--border)' }}
                  tickLine={false}
                  dy={6}
                />

                <YAxis
                  tickFormatter={fmtYAxis}
                  tick={{ fill: 'var(--ink-faint)', fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                  width={60}
                  dx={-4}
                />

                <Tooltip
                  content={(props) => (
                    <InstrTooltip
                      active={props.active}
                      payload={props.payload as Array<{ value?: number }> | undefined}
                      label={props.label as number | undefined}
                      currency={currency}
                      trades={instrTrades}
                    />
                  )}
                  cursor={{ stroke: 'var(--border)', strokeWidth: 1, strokeDasharray: '3 3' }}
                />

                <Area
                  type="monotone"
                  dataKey="price"
                  stroke="var(--chart-line)"
                  strokeWidth={1.5}
                  fill="url(#instrGrad)"
                  dot={false}
                  activeDot={{ r: 3, fill: 'var(--chart-line)', stroke: 'var(--bg)', strokeWidth: 2 }}
                  isAnimationActive={!prefersReducedMotion}
                  animationDuration={800}
                  animationEasing="ease-out"
                />

                {markers.map((m) => (
                  <ReferenceDot
                    key={m.id}
                    x={m.ts}
                    y={m.chartPrice!}
                    r={0}
                    shape={(sp: unknown) => {
                      const { cx = 0, cy = 0 } = sp as { cx?: number; cy?: number };
                      return m.type === 'buy' ? (
                        <g>
                          <circle cx={cx} cy={cy} r={12} fill="transparent" />
                          <polygon
                            points={`${cx},${cy - 8} ${cx + 6},${cy + 4} ${cx - 6},${cy + 4}`}
                            fill="var(--chart-buy)"
                            stroke="var(--bg)"
                            strokeWidth={1.5}
                          />
                        </g>
                      ) : (
                        <g>
                          <circle cx={cx} cy={cy} r={12} fill="transparent" />
                          <polygon
                            points={`${cx},${cy + 8} ${cx + 6},${cy - 4} ${cx - 6},${cy - 4}`}
                            fill="var(--chart-sell)"
                            stroke="var(--bg)"
                            strokeWidth={1.5}
                          />
                        </g>
                      );
                    }}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Trades table */}
      <div className="instr-trades">
        <div className="instr-section-label">Transactions</div>
        <table className="holdings-table" aria-label={`${instr?.symbol} transactions`}>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th className="right">Qty / Face</th>
              <th className="right">Price</th>
              <th className="right">Total Value</th>
              <th>Account</th>
            </tr>
          </thead>
          <tbody>
            {instrTrades.map((t) => {
              const acct = ACCOUNTS.find((a) => a.id === t.accountId);
              const faceValue = isFCN ? t.quantity * 100 : null;
              const totalVal = t.quantity * t.price;
              return (
                <tr key={t.id}>
                  <td className="num">{format(new Date(t.date + 'T00:00:00Z'), 'd MMM yyyy')}</td>
                  <td>
                    <span className={`trade-type-badge trade-type-badge--${t.type}`}>
                      {t.type === 'buy' ? '▲ Buy' : '▼ Sell'}
                    </span>
                  </td>
                  <td className="right num">
                    {faceValue !== null ? fmtPrice(faceValue, currency) : t.quantity.toLocaleString('en-US')}
                  </td>
                  <td className="right num">
                    {isFCN ? `${t.price.toFixed(2)} / 100` : fmtPrice(t.price, currency)}
                  </td>
                  <td className={`right num ${t.type === 'buy' ? 'gain' : 'loss'}`}>
                    {fmtPrice(totalVal, currency)}
                  </td>
                  <td className="muted">{acct?.institution ?? t.accountId}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Newsroom — live data with mock fallback for FCN or fetch failure */}
      {!isFCN && (() => {
        const news = liveNews.length > 0
          ? liveNews
          : (MOCK_NEWS[instrumentId] ?? []).map((item) => ({ ...item, dataSource: 'mock' as const }));
        if (newsLoading) {
          return (
            <div className="instr-news">
              <div className="news-section-header">Newsroom</div>
              <div className="news-list">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="news-item news-item--skeleton">
                    <div className="news-item__content">
                      <span className="skeleton skeleton--pub" />
                      <span className="skeleton skeleton--title" />
                      <span className="skeleton skeleton--title skeleton--short" />
                      <span className="skeleton skeleton--body" />
                      <span className="skeleton skeleton--body skeleton--short" />
                    </div>
                    <span className="skeleton skeleton--time" />
                  </div>
                ))}
              </div>
            </div>
          );
        }
        if (news.length === 0) return null;
        const sorted = news.slice().sort((a, b) =>
          (a.publisher === 'Seeking Alpha' ? 1 : 0) - (b.publisher === 'Seeking Alpha' ? 1 : 0)
        );
        const visible = sorted.slice(0, visibleCount);
        const hasMore = visibleCount < sorted.length;
        return (
          <div className="instr-news">
            <div className="news-section-header">Newsroom</div>
            <div className="news-list">
              {visible.map((item) => <NewsRow key={item.id} item={item} />)}
            </div>
            <p className="news-caught-up">
              {hasMore ? (
                <button className="news-more-btn" onClick={() => setVisibleCount((v) => v + 8)}>
                  More news
                </button>
              ) : (
                <a
                  href={`https://finance.yahoo.com/quote/${encodeURIComponent(instr?.symbol ?? '')}/news/`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  More {instr?.symbol} news on Yahoo
                </a>
              )}
            </p>
          </div>
        );
      })()}
    </div>
  );
}
