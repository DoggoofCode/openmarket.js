import {
  AreaChart, Area, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer, ReferenceDot,
} from 'recharts';
import { format } from 'date-fns';
import { PORTFOLIO_HISTORY, TRADE_MARKERS } from '../data/mock';
import type { TimeRange, TradeMarker } from '../types/portfolio';

interface Props {
  timeRange: TimeRange;
  onRangeChange: (r: TimeRange) => void;
  selectedAccountId: string | null;
}

const TODAY_TS = new Date('2026-06-22T00:00:00Z').getTime();
const DAY_MS = 24 * 60 * 60 * 1000;
const RANGES: TimeRange[] = ['1M', '3M', '6M', '1Y', 'All'];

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

function ChartTooltip({ active, payload, label, markers }: TooltipContentProps) {
  if (!active || !payload?.length) return null;
  const ts = label as number;
  const value = payload[0]?.value as number | undefined;
  if (value === undefined) return null;

  const tradesOnDay = markers.filter((m) => m.ts === ts);

  return (
    <div className="chart-tooltip" role="tooltip">
      <div className="chart-tooltip__date">{format(new Date(ts), 'd MMM yyyy')}</div>
      <div className="chart-tooltip__value num">{fmtCurrency(value)}</div>
      {tradesOnDay.map((t) => (
        <div key={t.tradeId} className="chart-tooltip__trade">
          <span className={t.type === 'buy' ? 'gain' : 'loss'}>
            {t.type === 'buy' ? '▲' : '▼'}
          </span>{' '}
          {t.instrumentSymbol} × {t.quantity.toLocaleString('en-US')} @ ${t.price.toFixed(2)}
        </div>
      ))}
    </div>
  );
}

export function PortfolioChart({ timeRange, onRangeChange, selectedAccountId }: Props) {
  const cutoff = cutoffForRange(timeRange);
  const filteredHistory = PORTFOLIO_HISTORY.filter((p) => p.ts >= cutoff);
  const filteredMarkers = TRADE_MARKERS.filter((m) => m.ts >= cutoff);

  const minTs = filteredHistory[0]?.ts ?? 0;
  const maxTs = filteredHistory[filteredHistory.length - 1]?.ts ?? 0;
  const axisTicks = getAxisTicks(timeRange, minTs, maxTs);

  return (
    <section className="chart-section" aria-label="Portfolio performance chart">
      <div className="chart-header">
        <span className="chart-title">Portfolio value over time</span>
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
          <AreaChart data={filteredHistory} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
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
                      <g opacity={opacity}>
                        <circle cx={cx} cy={cy} r={12} fill="transparent" />
                        <polygon
                          points={`${cx},${cy - size} ${cx + hw},${cy + size * 0.5} ${cx - hw},${cy + size * 0.5}`}
                          fill="var(--chart-buy)"
                          stroke="var(--bg)"
                          strokeWidth={highlighted ? 2 : 1.5}
                        />
                      </g>
                    ) : (
                      <g opacity={opacity}>
                        <circle cx={cx} cy={cy} r={12} fill="transparent" />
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
