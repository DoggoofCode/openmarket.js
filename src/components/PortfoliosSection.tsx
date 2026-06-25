import { useState, useMemo, useRef, useEffect } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceDot,
  PieChart, Pie, Cell,
} from 'recharts';
import { format } from 'date-fns';
import Folder from './Folder';
import { INSTRUMENTS, TRADES } from '../data/mock';
import { usePortfolioHistory } from '../hooks/usePortfolioHistory';
import type { HoldingRow, Portfolio, TimeRange, PortfolioPoint, TradeMarker } from '../types/portfolio';

// ── Formatters ─────────────────────────────────────────────────────────────
const fmtCompact = (v: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    notation: 'compact', maximumFractionDigits: 1,
  }).format(v);

const fmtFull = (v: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    minimumFractionDigits: 2,
  }).format(v);

const fmtSigned = (v: number) =>
  (v >= 0 ? '+' : '−') +
  new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    minimumFractionDigits: 2,
  }).format(Math.abs(v));

const fmtYAxis = (v: number): string => {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000)     return `$${(v / 1_000).toFixed(0)}k`;
  return `$${v}`;
};

// ── Chart helpers ──────────────────────────────────────────────────────────
const DETAIL_RANGES: TimeRange[] = ['1M', '3M', '6M', '1Y', 'All'];
const RANGE_DAYS: Record<TimeRange, number> = { '1M': 30, '3M': 90, '6M': 180, '1Y': 365, 'All': 0 };

const prefersReducedMotion =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function miniTickFormat(ts: number, range: TimeRange): string {
  const d = new Date(ts);
  if (range === '1M' || range === '3M') return format(d, 'MMM d');
  if (range === '6M' || range === '1Y') return format(d, 'MMM yy');
  return format(d, 'yyyy');
}

function getMiniTicks(points: PortfolioPoint[], range: TimeRange): number[] {
  if (points.length < 2) return [];
  const min = points[0].ts;
  const max = points[points.length - 1].ts;
  const count = range === '1M' || range === '3M' ? 3 : 5;
  return Array.from({ length: count }, (_, i) =>
    Math.round(min + (i / (count - 1)) * (max - min)),
  );
}

// ── Tooltip ────────────────────────────────────────────────────────────────
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

interface MiniTooltipProps {
  active?: boolean;
  payload?: Array<{ value?: number }>;
  label?: number;
  markers?: TradeMarker[];
}

function MiniTooltip({ active, payload, label, markers = [] }: MiniTooltipProps) {
  if (!active || !payload?.length) return null;
  const value = payload[0]?.value as number | undefined;
  if (value === undefined) return null;
  const hoveredTs = Number(label);
  const nearby = markers
    .filter(m => Math.abs(m.ts - hoveredTs) <= FIVE_DAYS_MS)
    .sort((a, b) => Math.abs(a.ts - hoveredTs) - Math.abs(b.ts - hoveredTs));
  return (
    <div className="chart-tooltip" role="tooltip">
      <div className="chart-tooltip__date">{format(new Date(hoveredTs), 'd MMM yyyy')}</div>
      <div className="chart-tooltip__value num">{fmtFull(value)}</div>
      {nearby.map(t => (
        <div key={t.tradeId} className="chart-tooltip__trade">
          <span className={t.type === 'buy' ? 'gain' : 'loss'}>
            {t.type === 'buy' ? '▲' : '▼'}
          </span>{' '}
          {t.instrumentSymbol} × {t.quantity} @ ${t.price.toFixed(2)}
          {t.ts !== hoveredTs && (
            <span className="faint" style={{ marginLeft: 6, fontSize: '0.625rem' }}>
              {format(new Date(t.ts), 'd MMM')}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Pie charts ─────────────────────────────────────────────────────────────
const SLICE_COLORS = [
  '#6366f1', '#22c55e', '#f59e0b', '#ef4444',
  '#3b82f6', '#ec4899', '#14b8a6', '#f97316',
];

interface PieSlice {
  name: string;
  value: number;
  color: string;
  isLoss?: boolean;
}

function DonutUnit({
  title,
  data,
  fmtVal,
}: {
  title: string;
  data: PieSlice[];
  fmtVal: (v: number) => string;
}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (data.length === 0 || total < 0.01) {
    return (
      <div className="pf-detail__pie-unit">
        <span className="pf-detail__pie-title">{title}</span>
        <span className="pf-detail__pie-empty">—</span>
      </div>
    );
  }
  return (
    <div className="pf-detail__pie-unit">
      <span className="pf-detail__pie-title">{title}</span>
      <div className="pf-detail__pie-body">
        <PieChart width={112} height={112}>
          <Pie
            data={data}
            dataKey="value"
            cx="50%"
            cy="50%"
            innerRadius={30}
            outerRadius={48}
            strokeWidth={1.5}
            stroke="var(--bg)"
            isAnimationActive={!prefersReducedMotion}
            animationDuration={400}
            animationEasing="ease-out"
          >
            {data.map((d, i) => (
              <Cell key={i} fill={d.color} opacity={d.isLoss ? 0.35 : 1} />
            ))}
          </Pie>
          <Tooltip
            allowEscapeViewBox={{ x: true, y: true }}
            wrapperStyle={{ zIndex: 10, pointerEvents: 'none' }}
            content={(props) => {
              if (!props.active || !props.payload?.length) return null;
              const entry = props.payload[0] as {
                name?: string; value?: number;
                payload?: { isLoss?: boolean };
              };
              const name   = entry.name ?? '';
              const value  = entry.value ?? 0;
              const isLoss = entry.payload?.isLoss;
              const pct    = total > 0 ? ((value / total) * 100).toFixed(1) : '0.0';
              return (
                <div className="pf-pie-tooltip" role="tooltip">
                  <div className="pf-pie-tooltip__name">{name}</div>
                  <div className={`pf-pie-tooltip__value num${isLoss ? ' loss' : ''}`}>
                    {isLoss ? '−' : ''}{fmtVal(value)}
                  </div>
                  <div className="pf-pie-tooltip__pct num">{pct}%</div>
                </div>
              );
            }}
          />
        </PieChart>
        <ul className="pf-detail__pie-legend" role="list">
          {data.map((d, i) => {
            const pct = total > 0 ? (d.value / total) * 100 : 0;
            return (
              <li key={i} className="pf-detail__pie-legend-item">
                <span
                  className="pf-detail__pie-dot"
                  style={{ background: d.color, opacity: d.isLoss ? 0.35 : 1 }}
                  aria-hidden="true"
                />
                <span className="pf-detail__pie-sym">{d.name}</span>
                <span className="pf-detail__pie-pct num">{pct.toFixed(0)}%</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// ── Component ──────────────────────────────────────────────────────────────
interface Props {
  portfolios:    Portfolio[];
  holdings:      HoldingRow[];
  onOpenManager: () => void;
}

export function PortfoliosSection({ portfolios, holdings, onOpenManager }: Props) {
  const [activeId, setActiveId]       = useState<string | null>(null);
  const [detailRange, setDetailRange] = useState<TimeRange>('All');
  const detailRef = useRef<HTMLDivElement>(null);
  const gridRef   = useRef<HTMLDivElement>(null);

  // Scroll the .content container to reveal the detail panel on mobile
  useEffect(() => {
    if (!activeId || !detailRef.current) return;
    const content = detailRef.current.closest('.content') as HTMLElement | null;
    if (!content) return;
    const id = setTimeout(() => {
      if (!detailRef.current) return;
      const panelTop    = detailRef.current.getBoundingClientRect().top;
      const contentTop  = content.getBoundingClientRect().top;
      content.scrollTo({ top: content.scrollTop + panelTop - contentTop - 12, behavior: 'smooth' });
    }, 60);
    return () => clearTimeout(id);
  }, [activeId]);

  // Collapse handler for mobile — close detail and scroll back to the folder grid
  const handleCollapse = () => {
    setActiveId(null);
    const grid = gridRef.current;
    if (!grid) return;
    const content = grid.closest('.content') as HTMLElement | null;
    if (!content) return;
    requestAnimationFrame(() => {
      const gridTop    = grid.getBoundingClientRect().top;
      const contentTop = content.getBoundingClientRect().top;
      content.scrollTo({ top: content.scrollTop + gridTop - contentTop - 12, behavior: 'smooth' });
    });
  };

  const holdingByInstrId = new Map(holdings.map(h => [h.instrumentId, h]));
  const activePf = activeId ? (portfolios.find(p => p.id === activeId) ?? null) : null;

  // Real historical prices via the API hook (called unconditionally per Rules of Hooks)
  const { history: realHistory, loading: pfLoading } =
    usePortfolioHistory(activePf?.instrumentIds ?? []);

  const pfHistory: PortfolioPoint[] = realHistory;

  // Slice to selected time range
  const chartData = useMemo((): PortfolioPoint[] => {
    if (pfHistory.length === 0) return [];
    if (detailRange === 'All') return pfHistory;
    const cutoff = Date.now() - RANGE_DAYS[detailRange] * 86_400_000;
    const filtered = pfHistory.filter(p => p.ts >= cutoff);
    return filtered.length > 1 ? filtered : pfHistory;
  }, [pfHistory, detailRange]);

  const axisTicks = getMiniTicks(chartData, detailRange);

  // Buy/sell markers for this portfolio's instruments, filtered to chart range
  const pfTradeMarkers = useMemo((): TradeMarker[] => {
    if (!activePf || pfHistory.length === 0) return [];
    const idSet = new Set(activePf.instrumentIds);
    const valueByDate = new Map(pfHistory.map(p => [p.date, p]));
    const rangeMin = chartData[0]?.ts ?? 0;
    const rangeMax = chartData[chartData.length - 1]?.ts ?? Infinity;
    return TRADES
      .filter(t => idSet.has(t.instrumentId))
      .flatMap(t => {
        const pt = valueByDate.get(t.date);
        if (!pt) return [];
        const ts = new Date(t.date + 'T00:00:00Z').getTime();
        if (ts < rangeMin || ts > rangeMax) return [];
        return [{
          tradeId: t.id,
          ts,
          portfolioValue: pt.value,
          type: t.type,
          accountId: t.accountId,
          instrumentSymbol: INSTRUMENTS[t.instrumentId]?.symbol ?? t.instrumentId,
          quantity: t.quantity,
          price: t.price,
        }];
      });
  }, [activePf, pfHistory, chartData]);

  // ── Active portfolio metrics ────────────────────────────────────────────
  const pfHoldings: HoldingRow[] = activePf
    ? activePf.instrumentIds
        .map(id => holdingByInstrId.get(id))
        .filter((h): h is HoldingRow => !!h)
    : [];

  const unownedIds = activePf
    ? activePf.instrumentIds.filter(id => !holdingByInstrId.has(id))
    : [];

  const totalValue    = pfHoldings.reduce((s, h) => s + h.marketValue, 0);
  const totalInvested = pfHoldings.reduce((s, h) => s + h.quantity * h.avgCostBasis, 0);
  const totalPnlAmt   = totalValue - totalInvested;
  const totalPnlPct   = totalInvested > 0 ? (totalPnlAmt / totalInvested) * 100 : 0;
  const dayPnl        = pfHoldings.reduce((s, h) => s + h.marketValue * (h.dayChangePct / 100), 0);
  const dayPnlPct     = totalValue > 0 ? (dayPnl / totalValue) * 100 : 0;

  // ── Holdings sorted by market value desc ────────────────────────────────
  const sortedHoldings = [...pfHoldings].sort((a, b) => b.marketValue - a.marketValue);

  const allocationData: PieSlice[] = sortedHoldings.map((h, i) => ({
    name: h.symbol,
    value: h.marketValue,
    color: SLICE_COLORS[i % SLICE_COLORS.length],
  }));

  const profitsData: PieSlice[] = sortedHoldings
    .map((h, i) => {
      const pnl = h.marketValue - h.quantity * h.avgCostBasis;
      return {
        name: h.symbol,
        value: Math.abs(pnl),
        color: SLICE_COLORS[i % SLICE_COLORS.length],
        isLoss: pnl < 0,
      };
    })
    .filter(d => d.value > 0.005);

  return (
    <section className="pf-section">

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="pf-section__header">
        <span className="pf-section__title">Portfolios</span>
        <button
          className="pf-menu__btn"
          onClick={onOpenManager}
          aria-label="Manage portfolios"
        >
          <span className="pf-menu__bar" />
          <span className="pf-menu__bar" />
          <span className="pf-menu__bar" />
        </button>
      </div>

      {/* ── Empty state ─────────────────────────────────────────────────── */}
      {portfolios.length === 0 && (
        <div className="pf-empty">
          <span className="pf-empty__label">No portfolios yet — press the menu to create one.</span>
        </div>
      )}

      {/* ── Folder grid ─────────────────────────────────────────────────── */}
      {portfolios.length > 0 && (
        <div className="pf-grid" ref={gridRef}>
          {portfolios.map(pf => {
            const pfH = pf.instrumentIds
              .map(id => holdingByInstrId.get(id))
              .filter((h): h is HoldingRow => !!h);
            const tv = pfH.reduce((s, h) => s + h.marketValue, 0);
            const isActive = activeId === pf.id;

            const top3 = [...pfH]
              .sort((a, b) => b.totalReturnPct - a.totalReturnPct)
              .slice(0, 3);

            const paperItems = top3.map(h => (
              <div key={h.instrumentId} className="pf-paper">
                <span className="pf-paper__sym">{h.symbol}</span>
                <span className={`pf-paper__ret${h.totalReturnPct >= 0 ? ' pf-paper__ret--gain' : ' pf-paper__ret--loss'}`}>
                  {h.totalReturnPct >= 0 ? '+' : ''}{h.totalReturnPct.toFixed(1)}%
                </span>
              </div>
            ));

            return (
              <div key={pf.id} className={`pf-card${isActive ? ' pf-card--active' : ''}`}>
                <div className="pf-card__folder-wrap">
                  <Folder
                    color={pf.color}
                    size={1.2}
                    items={paperItems}
                    isOpen={activeId === pf.id}
                    onToggle={isOpen => setActiveId(isOpen ? pf.id : null)}
                  />
                </div>
                <div className="pf-card__label">
                  <span className="pf-card__name">{pf.name}</span>
                  <span className="pf-card__value num">{fmtCompact(tv)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Detail panel ────────────────────────────────────────────────── */}
      {activePf && (
        <div className="pf-detail" key={activeId} ref={detailRef}>

          {/* Chart header */}
          <div className="pf-detail__chart-header">
            <span className="pf-detail__chart-title">
              <span
                className="pf-detail__color-dot"
                style={{ background: activePf.color }}
                aria-hidden="true"
              />
              {activePf.name}
              {pfLoading && (
                <span className="pf-detail__chart-note">loading…</span>
              )}
            </span>
            <div className="pf-detail__header-right">
              <nav className="pf-detail__ranges" aria-label="Chart time range">
                {DETAIL_RANGES.map(r => (
                  <button
                    key={r}
                    className={`pf-detail__range-btn${detailRange === r ? ' pf-detail__range-btn--active' : ''}`}
                    onClick={() => setDetailRange(r)}
                    aria-pressed={detailRange === r}
                  >
                    {r}
                  </button>
                ))}
              </nav>
              <button
                className="pf-detail__collapse-btn"
                onClick={handleCollapse}
                aria-label="Close portfolio detail"
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path d="M2 9L7 4L12 9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
            </div>
          </div>

          {/* Area chart */}
          {pfLoading ? (
            <div className="pf-detail__chart-empty pf-detail__chart-empty--loading" aria-label="Loading chart" />
          ) : chartData.length > 1 ? (
            <div className="pf-detail__chart" aria-label={`${activePf.name} value chart`}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="pfDetailGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%"   stopColor={activePf.color} stopOpacity={0.22} />
                      <stop offset="100%" stopColor={activePf.color} stopOpacity={0}    />
                    </linearGradient>
                  </defs>

                  <XAxis
                    dataKey="ts"
                    type="number"
                    scale="time"
                    domain={['dataMin', 'dataMax']}
                    ticks={axisTicks}
                    tickFormatter={(ts: number) => miniTickFormat(ts, detailRange)}
                    tick={{ fill: 'var(--ink-faint)', fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' }}
                    axisLine={{ stroke: 'var(--border)' }}
                    tickLine={false}
                    dy={5}
                  />

                  <YAxis
                    tickFormatter={fmtYAxis}
                    tick={{ fill: 'var(--ink-faint)', fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                    dx={-2}
                  />

                  <Tooltip
                    content={(props) => (
                      <MiniTooltip
                        active={props.active}
                        payload={props.payload as Array<{ value?: number }> | undefined}
                        label={props.label as number | undefined}
                        markers={pfTradeMarkers}
                      />
                    )}
                    cursor={{ stroke: 'var(--border)', strokeWidth: 1, strokeDasharray: '3 3' }}
                  />

                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke={activePf.color}
                    strokeWidth={1.5}
                    fill="url(#pfDetailGrad)"
                    dot={false}
                    activeDot={{ r: 3, fill: activePf.color, stroke: 'var(--bg)', strokeWidth: 2 }}
                    isAnimationActive={!prefersReducedMotion}
                    animationDuration={600}
                    animationEasing="ease-out"
                  />

                  {pfTradeMarkers.map(marker => {
                    const size = 5;
                    const hw = size * 0.75;
                    return (
                      <ReferenceDot
                        key={marker.tradeId}
                        x={marker.ts}
                        y={marker.portfolioValue}
                        r={0}
                        shape={(shapeProps: unknown) => {
                          const { cx = 0, cy = 0 } = shapeProps as { cx?: number; cy?: number };
                          return marker.type === 'buy' ? (
                            <g pointerEvents="none">
                              <polygon
                                points={`${cx},${cy - size} ${cx + hw},${cy + size * 0.5} ${cx - hw},${cy + size * 0.5}`}
                                fill="var(--chart-buy)"
                                stroke="var(--bg)"
                                strokeWidth={1.5}
                              />
                            </g>
                          ) : (
                            <g pointerEvents="none">
                              <polygon
                                points={`${cx},${cy + size} ${cx + hw},${cy - size * 0.5} ${cx - hw},${cy - size * 0.5}`}
                                fill="var(--chart-sell)"
                                stroke="var(--bg)"
                                strokeWidth={1.5}
                              />
                            </g>
                          );
                        }}
                      />
                    );
                  })}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="pf-detail__chart-empty">
              No price history available
            </div>
          )}

          {/* Metrics row */}
          <div className="pf-detail__metrics">
            <div className="pf-detail__metric pf-detail__metric--primary">
              <span className="pf-detail__metric-label">Current value</span>
              <span className="pf-detail__metric-value num">{fmtFull(totalValue)}</span>
            </div>
            <div className="pf-detail__metric">
              <span className="pf-detail__metric-label">Invested</span>
              <span className="pf-detail__metric-value num">{fmtFull(totalInvested)}</span>
            </div>
            <div className="pf-detail__metric">
              <span className="pf-detail__metric-label">Total return</span>
              <span className={`pf-detail__metric-value num${totalPnlAmt >= 0 ? ' gain' : ' loss'}`}>
                {fmtSigned(totalPnlAmt)}
              </span>
              <span className={`pf-detail__metric-sub num${totalPnlAmt >= 0 ? ' gain' : ' loss'}`}>
                {totalPnlPct >= 0 ? '+' : ''}{totalPnlPct.toFixed(2)}%
              </span>
            </div>
            <div className="pf-detail__metric">
              <span className="pf-detail__metric-label">Day P&amp;L</span>
              <span className={`pf-detail__metric-value num${dayPnl >= 0 ? ' gain' : ' loss'}`}>
                {fmtSigned(dayPnl)}
              </span>
              <span className={`pf-detail__metric-sub num${dayPnl >= 0 ? ' gain' : ' loss'}`}>
                {dayPnlPct >= 0 ? '+' : ''}{dayPnlPct.toFixed(2)}%
              </span>
            </div>
          </div>

          {/* Holdings + pie charts */}
          {(pfHoldings.length > 0 || unownedIds.length > 0) && (
            <div className="pf-detail__holdings">
              <div className="pf-detail__holdings-split">

                {/* Left: two pie charts */}
                {sortedHoldings.length > 0 && (
                  <div className="pf-detail__pie-panel">
                    <DonutUnit title="Allocation" data={allocationData} fmtVal={fmtCompact} />
                    <DonutUnit title="P&L breakdown" data={profitsData} fmtVal={fmtFull} />
                  </div>
                )}

                {/* Right: compact table */}
                <div className="pf-detail__holdings-left">
                  <div className="pf-detail__holding pf-detail__holding--header" aria-hidden="true">
                    <span>Symbol</span>
                    <span>Name</span>
                    <span>Market value</span>
                    <span>Day P&amp;L</span>
                    <span>Total return</span>
                  </div>

                  {sortedHoldings.map(h => {
                    const costAmt   = h.quantity * h.avgCostBasis;
                    const totalPnl  = h.marketValue - costAmt;
                    const dayPnlAmt = Math.round(h.marketValue * (h.dayChangePct / 100) * 100) / 100;
                    return (
                      <div key={`${h.instrumentId}-${h.accountId}`} className="pf-detail__holding">
                        <span className="pf-detail__sym">{h.symbol}</span>
                        <span className="pf-detail__hname">{h.name}</span>
                        <span className="pf-detail__mv num">{fmtFull(h.marketValue)}</span>
                        <div className="pf-detail__pnl">
                          <span className={`pf-detail__pnl-amt num${dayPnlAmt >= 0 ? ' gain' : ' loss'}`}>
                            {fmtSigned(dayPnlAmt)}
                          </span>
                          <span className={`pf-detail__pnl-pct num${h.dayChangePct >= 0 ? ' gain' : ' loss'}`}>
                            {h.dayChangePct >= 0 ? '+' : ''}{h.dayChangePct.toFixed(2)}%
                          </span>
                        </div>
                        <div className="pf-detail__pnl">
                          <span className={`pf-detail__pnl-amt num${totalPnl >= 0 ? ' gain' : ' loss'}`}>
                            {fmtSigned(totalPnl)}
                          </span>
                          <span className={`pf-detail__pnl-pct num${h.totalReturnPct >= 0 ? ' gain' : ' loss'}`}>
                            {h.totalReturnPct >= 0 ? '+' : ''}{h.totalReturnPct.toFixed(2)}%
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {unownedIds.map(id => (
                    <div key={id} className="pf-detail__holding pf-detail__holding--unowned">
                      <span className="pf-detail__sym">{INSTRUMENTS[id]?.symbol ?? id}</span>
                      <span className="pf-detail__hname">{INSTRUMENTS[id]?.name}</span>
                      <span className="pf-detail__mv num" style={{ color: 'var(--ink-faint)' }}>—</span>
                      <div className="pf-detail__pnl">
                        <span className="pf-detail__pnl-amt num" style={{ color: 'var(--ink-faint)' }}>not held</span>
                      </div>
                      <div className="pf-detail__pnl" />
                    </div>
                  ))}
                </div>

              </div>
            </div>
          )}

          {pfHoldings.length === 0 && unownedIds.length === 0 && (
            <p className="pf-detail__empty-holdings">
              No instruments assigned to this portfolio.
            </p>
          )}
        </div>
      )}

    </section>
  );
}
