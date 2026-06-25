import { useMemo } from 'react';
import {
  AreaChart, Area, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer, ReferenceDot,
} from 'recharts';
import { format } from 'date-fns';
import {
  PORTFOLIO_HISTORY, TRADE_MARKERS, INSTRUMENTS,
  buildTradeMarkersFromHistory,
} from '../data/mock';
import { usePortfolioHistory } from '../hooks/usePortfolioHistory';
import type { TimeRange, TradeMarker } from '../types/portfolio';

interface Props {
  timeRange: TimeRange;
  onRangeChange: (r: TimeRange) => void;
  selectedAccountId: string | null;
}

const TODAY_TS = new Date('2026-06-22T00:00:00Z').getTime();
const DAY_MS = 24 * 60 * 60 * 1000;
const RANGES: TimeRange[] = ['1M', '3M', '6M', '1Y', 'All'];

// Instruments that appear in the total portfolio (all of them)
const ALL_INSTRUMENT_IDS = Object.keys(INSTRUMENTS);

// Thin daily data to ~1 point per week for the All view, always keeping trade dates.
// Without this, the All range has ~1341 points over ~1100px (0.82px/pt) and Recharts'
// pixel-based bisection skips roughly 1 in 5 data points entirely.
function downsample<T extends { date: string }>(points: T[], step: number, tradeDateSet: Set<string>): T[] {
  return points.filter((p, i) =>
    i % step === 0 ||
    i === points.length - 1 ||
    tradeDateSet.has(p.date),
  );
}

const RANGE_DAYS: Record<TimeRange, number> = {
  '1M': 30, '3M': 90, '6M': 180, '1Y': 365, 'All': 0,
};

function cutoffForRange(r: TimeRange): number {
  if (r === 'All') return 0;
  return TODAY_TS - RANGE_DAYS[r] * DAY_MS;
}

function tickFormat(ts: number, range: TimeRange): string {
  const d = new Date(ts);
  if (range === '1M') return format(d, 'd MMM');
  if (range === '3M') return format(d, 'MMM d');
  if (range === '6M') return format(d, 'MMM');
  if (range === '1Y') return format(d, 'MMM yy');
  return format(d, 'yyyy');
}

function getAxisTicks(range: TimeRange, minTs: number, maxTs: number): number[] {
  if (range === 'All') {
    return [2021, 2022, 2023, 2024, 2025, 2026, 2027]
      .map((y) => new Date(`${y}-01-01T00:00:00Z`).getTime())
      .filter((ts) => ts >= minTs && ts <= maxTs);
  }
  if (range === '1Y') {
    const ticks: number[] = [];
    for (let i = 0; i <= 12; i += 2) {
      const d = new Date(TODAY_TS - (12 - i) * 30 * DAY_MS);
      d.setUTCDate(1);
      const ts = d.getTime();
      if (ts >= minTs && ts <= maxTs) ticks.push(ts);
    }
    return ticks;
  }
  // For 1M / 3M / 6M: 5 evenly spaced ticks
  const step = (maxTs - minTs) / 4;
  return [0, 1, 2, 3, 4].map((i) => Math.round(minTs + i * step));
}

function fmtCurrency(v: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD',
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(v);
}

function fmtYAxis(v: number): string {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}k`;
  return `$${v}`;
}

const prefersReducedMotion =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface TooltipContentProps {
  active?: boolean;
  payload?: Array<{ value?: number }>;
  label?: number;
  markers: TradeMarker[];
}

const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

function ChartTooltip({ active, payload, label, markers }: TooltipContentProps) {
  if (!active || !payload?.length) return null;
  const hoveredTs = Number(label);
  const value = payload[0]?.value as number | undefined;
  if (value === undefined) return null;

  const nearbyTrades = markers
    .filter((m) => Math.abs(m.ts - hoveredTs) <= FIVE_DAYS_MS)
    .sort((a, b) => Math.abs(a.ts - hoveredTs) - Math.abs(b.ts - hoveredTs));

  return (
    <div className="chart-tooltip" role="tooltip">
      <div className="chart-tooltip__date">{format(new Date(hoveredTs), 'd MMM yyyy')}</div>
      <div className="chart-tooltip__value num">{fmtCurrency(value)}</div>
      {nearbyTrades.map((t) => (
        <div key={t.tradeId} className="chart-tooltip__trade">
          <span className={t.type === 'buy' ? 'gain' : 'loss'}>
            {t.type === 'buy' ? '▲' : '▼'}
          </span>{' '}
          {t.instrumentSymbol} × {t.quantity.toLocaleString('en-US')} @ ${t.price.toFixed(2)}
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

export function PortfolioChart({ timeRange, onRangeChange, selectedAccountId }: Props) {
  // Fetch real history for all instruments; GBM PORTFOLIO_HISTORY used while loading
  const { history: realHistory, loading, isReal } = usePortfolioHistory(ALL_INSTRUMENT_IDS);

  const baseHistory   = !loading && realHistory.length > 0 ? realHistory : PORTFOLIO_HISTORY;
  const baseMarkers   = useMemo(
    () => !loading && realHistory.length > 0
      ? buildTradeMarkersFromHistory(realHistory)
      : TRADE_MARKERS,
    [loading, realHistory],
  );

  // Rebuild trade-date set whenever markers change (needed by downsample)
  const tradeDateSet  = useMemo(
    () => new Set(baseMarkers.map(m => new Date(m.ts).toISOString().slice(0, 10))),
    [baseMarkers],
  );

  const cutoff = cutoffForRange(timeRange);
  const filteredHistory = baseHistory.filter((p) => p.ts >= cutoff);
  const chartHistory    = timeRange === 'All'
    ? downsample(filteredHistory, 5, tradeDateSet)
    : filteredHistory;
  const filteredMarkers = baseMarkers.filter((m) => m.ts >= cutoff);

  const minTs      = filteredHistory[0]?.ts ?? 0;
  const maxTs      = filteredHistory[filteredHistory.length - 1]?.ts ?? 0;
  const axisTicks  = getAxisTicks(timeRange, minTs, maxTs);

  return (
    <section className="chart-section" aria-label="Portfolio performance chart">
      <div className="chart-header">
        <span className="chart-title">
          Portfolio value over time
          {loading && (
            <span className="chart-title__note">loading real prices…</span>
          )}
          {!loading && !isReal && (
            <span className="chart-title__note">simulated history</span>
          )}
        </span>
        <nav className="chart-range" aria-label="Time range">
          {RANGES.map((r) => (
            <button
              key={r}
              className={`chart-range__btn ${timeRange === r ? 'chart-range__btn--active' : ''}`}
              onClick={() => onRangeChange(r)}
              aria-pressed={timeRange === r}
            >
              {r}
            </button>
          ))}
        </nav>
      </div>

      <div className="chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartHistory} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-line)" stopOpacity={0.14} />
                <stop offset="100%" stopColor="var(--chart-line)" stopOpacity={0} />
              </linearGradient>
            </defs>

            <CartesianGrid
              strokeDasharray="2 4"
              stroke="var(--chart-grid)"
              vertical={false}
            />

            <XAxis
              dataKey="ts"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              ticks={axisTicks}
              tickFormatter={(ts: number) => tickFormat(ts, timeRange)}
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
                <ChartTooltip
                  active={props.active}
                  payload={(props.payload as Array<{ value?: number }> | undefined)}
                  label={props.label as number | undefined}
                  markers={filteredMarkers}
                />
              )}
              cursor={{ stroke: 'var(--border)', strokeWidth: 1, strokeDasharray: '3 3' }}
            />

            <Area
              type="monotone"
              dataKey="value"
              stroke="var(--chart-line)"
              strokeWidth={1.5}
              fill="url(#areaGrad)"
              dot={false}
              activeDot={{ r: 3, fill: 'var(--chart-line)', stroke: 'var(--bg)', strokeWidth: 2 }}
              isAnimationActive={!prefersReducedMotion}
              animationDuration={prefersReducedMotion ? 0 : 1000}
              animationEasing="ease-out"
            />

            {filteredMarkers.map((marker) => {
              const dimmed = selectedAccountId !== null && marker.accountId !== selectedAccountId;
              const highlighted = selectedAccountId !== null && marker.accountId === selectedAccountId;
              const size = dimmed ? 4 : highlighted ? 8 : 6;
              const opacity = dimmed ? 0.2 : 1;
              return (
                <ReferenceDot
                  key={marker.tradeId}
                  x={marker.ts}
                  y={marker.portfolioValue}
                  r={0}
                  shape={(shapeProps: unknown) => {
                    const { cx = 0, cy = 0 } = shapeProps as { cx?: number; cy?: number };
                    const hw = size * 0.75;
                    return marker.type === 'buy' ? (
                      <g opacity={opacity} pointerEvents="none">
                        <polygon
                          points={`${cx},${cy - size} ${cx + hw},${cy + size * 0.5} ${cx - hw},${cy + size * 0.5}`}
                          fill="var(--chart-buy)"
                          stroke="var(--bg)"
                          strokeWidth={highlighted ? 2 : 1.5}
                        />
                      </g>
                    ) : (
                      <g opacity={opacity} pointerEvents="none">
                        <polygon
                          points={`${cx},${cy + size} ${cx + hw},${cy - size * 0.5} ${cx - hw},${cy - size * 0.5}`}
                          fill="var(--chart-sell)"
                          stroke="var(--bg)"
                          strokeWidth={highlighted ? 2 : 1.5}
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

      <div className="chart-legend" aria-hidden="true">
        <span className="chart-legend__item">
          <span className="chart-legend__mark chart-legend__mark--buy" />
          Buy
        </span>
        <span className="chart-legend__item">
          <span className="chart-legend__mark chart-legend__mark--sell" />
          Sell
        </span>
      </div>
    </section>
  );
}
