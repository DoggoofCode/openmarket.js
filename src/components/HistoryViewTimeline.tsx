import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { format } from 'date-fns';
import { TRADES, INSTRUMENTS, ACCOUNTS, PRICE_HISTORIES } from '../data/mock';
import type { TradeEvent, Instrument, Account } from '../types/portfolio';

// ─── Layout (px) ─────────────────────────────────────────────────────────────
const NODE_SPACING = 160;
const H_PADDING    = 100;
const CARD_W       = 260;

// ─── Price lookup — walks back up to 7 days to find the last trading-day price.
// Direct get(TODAY) misses weekends and market holidays.
const TODAY = new Date().toISOString().slice(0, 10);

function getLatestPrice(instrumentId: string): number | undefined {
  const priceMap = PRICE_HISTORIES[instrumentId];
  if (!priceMap) return undefined;
  const d = new Date(TODAY + 'T00:00:00Z');
  for (let i = 0; i < 7; i++) {
    const key = d.toISOString().slice(0, 10);
    const p   = priceMap.get(key);
    if (p !== undefined && p > 0) return p;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return undefined;
}

// ─── Types ────────────────────────────────────────────────────────────────────
interface EnrichedTrade extends TradeEvent {
  instr:             Instrument | undefined;
  account:           Account    | undefined;
  totalValue:        number;
  // — buys —
  remainingQty?:     number;
  soldQty?:          number;
  soldPnl?:          number;   // realized from sells that consumed this lot
  currentPrice?:     number;
  unrealizedPnl?:    number;
  unrealizedPnlPct?: number;
  // — sells —
  realizedPnl?:      number;
  realizedPnlPct?:   number;
  avgFifoCost?:      number;
}

// ─── FIFO lot ─────────────────────────────────────────────────────────────────
interface FifoLot {
  tradeId:   string;
  remaining: number;
  original:  number;
  cost:      number;
  soldPnl:   number;
}

// ─── Data — FIFO enrichment ────────────────────────────────────────────────
function buildTrades(currentPrices: Record<string, number>): EnrichedTrade[] {
  const sorted = [...TRADES].sort((a, b) => a.date.localeCompare(b.date));
  const queues: Record<string, FifoLot[]> = {};
  const lotMap:  Record<string, FifoLot>  = {};
  const sellMeta: Record<string, {
    avgFifoCost: number; realizedPnl: number; realizedPnlPct: number;
  }> = {};

  for (const trade of sorted) {
    if (trade.type === 'buy') {
      const lot: FifoLot = {
        tradeId:   trade.id,
        remaining: trade.quantity,
        original:  trade.quantity,
        cost:      trade.price,
        soldPnl:   0,
      };
      queues[trade.instrumentId] = queues[trade.instrumentId] ?? [];
      queues[trade.instrumentId].push(lot);
      lotMap[trade.id] = lot;
    } else {
      let qtyLeft = trade.quantity;
      let totalCost = 0;
      let totalPnl  = 0;
      const queue = queues[trade.instrumentId] ?? [];
      while (qtyLeft > 0 && queue.length > 0) {
        const lot      = queue[0];
        const consumed = Math.min(lot.remaining, qtyLeft);
        const pnl      = (trade.price - lot.cost) * consumed;
        totalCost    += lot.cost * consumed;
        totalPnl     += pnl;
        lot.soldPnl  += pnl;
        lot.remaining -= consumed;
        qtyLeft       -= consumed;
        if (lot.remaining === 0) queue.shift();
      }
      const avgFifoCost    = trade.quantity > 0 ? totalCost / trade.quantity : 0;
      const realizedPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0;
      sellMeta[trade.id]   = { avgFifoCost, realizedPnl: totalPnl, realizedPnlPct };
    }
  }

  return sorted.map((trade) => {
    const instr      = INSTRUMENTS[trade.instrumentId];
    const account    = ACCOUNTS.find((a) => a.id === trade.accountId);
    const totalValue = trade.quantity * trade.price;

    if (trade.type === 'buy') {
      const lot          = lotMap[trade.id];
      const remainingQty = lot?.remaining ?? trade.quantity;
      const soldQty      = trade.quantity - remainingQty;
      const soldPnl      = lot?.soldPnl ?? 0;
      // Prefer live prices passed in from Dashboard; fall back to simulated GBM prices
      const currentPrice = currentPrices[trade.instrumentId] ?? getLatestPrice(trade.instrumentId);
      let unrealizedPnl: number | undefined;
      let unrealizedPnlPct: number | undefined;
      if (currentPrice !== undefined && remainingQty > 0) {
        unrealizedPnl    = (currentPrice - trade.price) * remainingQty;
        unrealizedPnlPct = ((currentPrice - trade.price) / trade.price) * 100;
      }
      return {
        ...trade, instr, account, totalValue,
        remainingQty, soldQty, soldPnl,
        currentPrice, unrealizedPnl, unrealizedPnlPct,
      };
    } else {
      const meta = sellMeta[trade.id];
      return {
        ...trade, instr, account, totalValue,
        realizedPnl:    meta?.realizedPnl,
        realizedPnlPct: meta?.realizedPnlPct,
        avgFifoCost:    meta?.avgFifoCost,
      };
    }
  });
}

// ─── Formatters ───────────────────────────────────────────────────────────────
const ACCT_TYPE: Record<string, string> = {
  brokerage: 'Brokerage',
  isa:       'ISA',
  pension:   'Pension',
};

function fmtM(v: number, currency: string) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency,
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(v);
}

function fmtQty(n: number) { return n.toLocaleString('en-US'); }

function fmtDate(iso: string) {
  return format(new Date(iso + 'T00:00:00Z'), 'd MMM yyyy');
}

function sign(v: number)  { return v >= 0 ? '+' : '−'; }
function cls(v: number)   { return v >= 0 ? 'gain' : 'loss'; }

// ─── Trade card — always visible, inline key-value hierarchy ──────────────────
function TradeCard({
  trade, above, clampOffset, hovered, isMatch, isActive, isDim,
}: {
  trade: EnrichedTrade; above: boolean; clampOffset: number; hovered: boolean;
  isMatch?: boolean; isActive?: boolean; isDim?: boolean;
}) {
  const isFCN    = trade.instr?.type === 'fixed-coupon';
  const currency = trade.instr?.currency ?? 'USD';
  const f        = (v: number) => fmtM(v, currency);
  const isBuy    = trade.type === 'buy';

  const badgeClass = trade.instr?.type === 'stock' ? 'type-badge--stock'
    : trade.instr?.type === 'etf'   ? 'type-badge--etf'
    : 'type-badge--fixed-coupon';
  const badgeLabel = trade.instr?.type === 'stock' ? 'STK'
    : trade.instr?.type === 'etf'   ? 'ETF' : 'FCN';

  // Unit description — what was traded and at what price
  const unitLine = isFCN
    ? `${fmtQty(trade.quantity * 100)} face · ${trade.price.toFixed(2)} / 100`
    : `${fmtQty(trade.quantity)} sh · ${f(trade.price)} / sh`;

  // Current price label — bonds quote per 100, equities per share
  const priceUnit = isFCN ? '/ 100' : '/ sh';

  const acctStr = trade.account
    ? `${trade.account.institution} ${ACCT_TYPE[trade.account.type] ?? trade.account.type}`
    : trade.accountId;

  const hasUnrealized = isBuy && trade.unrealizedPnl !== undefined
    && (trade.remainingQty ?? 0) > 0;
  const hasSold = isBuy && (trade.soldQty ?? 0) > 0 && trade.soldPnl !== undefined;
  const hasRealized = !isBuy && trade.realizedPnl !== undefined;

  // Mirror the anchor fraction used when computing clampOffset in the parent
  const anchorFrac = above ? 0.15 : 0.85;

  return (
    <div
      className={[
        `htl-card htl-card--${above ? 'above' : 'below'}`,
        hovered  ? 'htl-card--hovered'      : '',
        isMatch  ? 'htl-card--match'        : '',
        isActive ? 'htl-card--active-match' : '',
        isDim    ? 'htl-card--dim'          : '',
      ].filter(Boolean).join(' ')}
      style={{ transform: `translateX(calc(-${anchorFrac * 100}% + ${clampOffset}px))` }}
    >
      {/* ── Identity ──────────────────────────────────────────────────── */}
      <div className="htl-card__header">
        <div className="htl-card__ident">
          <span className={`type-badge ${badgeClass}`}>{badgeLabel}</span>
          <span className="htl-card__sym">{trade.instr?.symbol ?? trade.instrumentId}</span>
        </div>
        <span className={`htl-card__verb htl-card__verb--${trade.type}`}>
          {isBuy ? '▲ Bought' : '▼ Sold'}
        </span>
      </div>
      <span className="htl-card__name">{trade.instr?.name ?? '—'}</span>

      <div className="htl-card__sep" />

      {/* ── Hero: invested / proceeds ─────────────────────────────────── */}
      <div className="htl-card__kv">
        <span className="htl-card__k">{isBuy ? 'Invested' : 'Proceeds'}</span>
        <span className="htl-card__v htl-card__v--hero num">{f(trade.totalValue)}</span>
      </div>
      <span className="htl-card__sub num">{unitLine}</span>

      {/* ── Unrealized P&L (held portion of a buy) ───────────────────── */}
      {hasUnrealized && (
        <>
          <div className="htl-card__kv htl-card__kv--push">
            <span className="htl-card__k">Unrealized</span>
            <span className={`htl-card__v htl-card__v--pnl num htl-card__v--${cls(trade.unrealizedPnl!)}`}>
              {sign(trade.unrealizedPnl!)}{f(Math.abs(trade.unrealizedPnl!))}
              <span className="htl-card__pct">
                {' '}({trade.unrealizedPnlPct! >= 0 ? '+' : ''}{trade.unrealizedPnlPct!.toFixed(1)}%)
              </span>
            </span>
          </div>
          <span className="htl-card__sub">
            {fmtQty(trade.remainingQty!)} sh held
            {trade.currentPrice !== undefined
              ? ` · now ${f(trade.currentPrice)} ${priceUnit}`
              : ''}
          </span>
        </>
      )}

      {/* ── Realized P&L from this lot (partially-sold buy) ──────────── */}
      {hasSold && (
        <div className="htl-card__kv htl-card__kv--push">
          <span className="htl-card__k">Realized</span>
          <span className={`htl-card__v htl-card__v--pnl num htl-card__v--${cls(trade.soldPnl!)}`}>
            {sign(trade.soldPnl!)}{f(Math.abs(trade.soldPnl!))}
            <span className="htl-card__sub-inline"> on {fmtQty(trade.soldQty!)} sold</span>
          </span>
        </div>
      )}

      {/* ── Realized P&L (sell trade) ─────────────────────────────────── */}
      {hasRealized && (
        <>
          <div className="htl-card__kv htl-card__kv--push">
            <span className="htl-card__k">Realized P&amp;L</span>
            <span className={`htl-card__v htl-card__v--pnl num htl-card__v--${cls(trade.realizedPnl!)}`}>
              {sign(trade.realizedPnl!)}{f(Math.abs(trade.realizedPnl!))}
              {trade.realizedPnlPct !== undefined && (
                <span className="htl-card__pct">
                  {' '}({trade.realizedPnlPct >= 0 ? '+' : ''}{trade.realizedPnlPct.toFixed(1)}%)
                </span>
              )}
            </span>
          </div>
          {trade.avgFifoCost !== undefined && (
            <span className="htl-card__sub">
              FIFO cost {isFCN
                ? `${trade.avgFifoCost.toFixed(2)} / 100`
                : `${f(trade.avgFifoCost)} / sh`}
            </span>
          )}
        </>
      )}

      <div className="htl-card__sep" />

      {/* ── Footer: account + date ────────────────────────────────────── */}
      <span className="htl-card__footer">{acctStr} · {fmtDate(trade.date)}</span>
    </div>
  );
}

// ─── Icons ────────────────────────────────────────────────────────────────────
function BuyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path d="M5 9V1M2 4l3-3 3 3" stroke="currentColor" strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function SellIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path d="M5 1v8M2 6l3 3 3-3" stroke="currentColor" strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────
export function HistoryViewTimeline({
  currentPrices = {},
  searchQuery   = '',
}: {
  currentPrices?: Record<string, number>;
  searchQuery?:   string;
}) {
  const trades = useMemo(() => buildTrades(currentPrices), [currentPrices]);

  // ── Search match ids ───────────────────────────────────────────────────────
  const matchIds = useMemo<string[]>(() => {
    if (!searchQuery) return [];
    const q = searchQuery.toLowerCase();
    return trades
      .filter(t =>
        t.instr?.symbol?.toLowerCase().includes(q) ||
        t.instr?.name?.toLowerCase().includes(q),
      )
      .map(t => t.id);
  }, [trades, searchQuery]);

  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const [hoveredId, setHoveredId]        = useState<string | null>(null);
  const [containerHeight, setContainerH] = useState(0);
  const [thumb, setThumb]                = useState({ width: 1, left: 0 });

  const outerRef   = useRef<HTMLDivElement>(null);
  const dragging   = useRef(false);
  const dragStartX = useRef(0);
  const dragScroll = useRef(0);
  const velX       = useRef(0);
  const lastX      = useRef(0);
  const lastT      = useRef(0);
  const rafId      = useRef(0);

  const totalWidth = trades.length * NODE_SPACING + H_PADDING * 2;

  // ── Measure container height ───────────────────────────────────────────────
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setContainerH(el.clientHeight));
    ro.observe(el);
    setContainerH(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  const spineY = containerHeight > 0 ? Math.floor(containerHeight / 2) : 200;

  // ── Scrollbar sync ────────────────────────────────────────────────────────
  const syncThumb = useCallback(() => {
    const el = outerRef.current;
    if (!el) return;
    const max   = el.scrollWidth - el.clientWidth;
    const ratio = max > 0 ? el.scrollLeft / max : 0;
    const w     = el.clientWidth / el.scrollWidth;
    setThumb({ width: w, left: ratio * (1 - w) });
  }, []);

  // ── Wheel → horizontal ────────────────────────────────────────────────────
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(rafId.current);
      el.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * 0.9;
      syncThumb();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [syncThumb]);

  // ── Momentum ──────────────────────────────────────────────────────────────
  const startMomentum = useCallback(() => {
    const el = outerRef.current;
    if (!el) return;
    const tick = () => {
      if (Math.abs(velX.current) < 0.4) return;
      el.scrollLeft += velX.current;
      velX.current  *= 0.91;
      syncThumb();
      rafId.current = requestAnimationFrame(tick);
    };
    rafId.current = requestAnimationFrame(tick);
  }, [syncThumb]);

  // ── Drag ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;

    const down = (e: MouseEvent) => {
      cancelAnimationFrame(rafId.current);
      dragging.current   = true;
      dragStartX.current = e.clientX;
      dragScroll.current = el.scrollLeft;
      lastX.current      = e.clientX;
      lastT.current      = performance.now();
      velX.current       = 0;
      el.style.cursor    = 'grabbing';
    };
    const move = (e: MouseEvent) => {
      if (!dragging.current) return;
      el.scrollLeft = dragScroll.current - (e.clientX - dragStartX.current);
      const now = performance.now();
      const dt  = now - lastT.current;
      if (dt > 0) velX.current = -((e.clientX - lastX.current) / dt) * 16;
      lastX.current = e.clientX;
      lastT.current = now;
      syncThumb();
    };
    const up = () => {
      if (!dragging.current) return;
      dragging.current = false;
      el.style.cursor  = '';
      startMomentum();
    };

    el.addEventListener('mousedown', down);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      el.removeEventListener('mousedown', down);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
  }, [syncThumb, startMomentum]);

  useEffect(syncThumb, [syncThumb, containerHeight]);

  // ── Search effects ─────────────────────────────────────────────────────────
  useEffect(() => { setActiveMatchIdx(0); }, [searchQuery]);

  useEffect(() => {
    if (!searchQuery || matchIds.length === 0) return;
    const el = outerRef.current;
    if (!el) return;
    const activeId  = matchIds[activeMatchIdx % matchIds.length];
    const tradeIdx  = trades.findIndex(t => t.id === activeId);
    if (tradeIdx < 0) return;
    const cx = H_PADDING + tradeIdx * NODE_SPACING;
    el.scrollTo({ left: Math.max(0, cx - el.clientWidth / 2), behavior: 'smooth' });
  }, [activeMatchIdx, matchIds, searchQuery, trades]);

  useEffect(() => {
    if (!searchQuery || matchIds.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        setActiveMatchIdx(prev => (prev + 1) % matchIds.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchQuery, matchIds]);

  return (
    <div className="htl-wrapper">
      <div ref={outerRef} className="htl-outer" onScroll={syncThumb}>
        {containerHeight > 0 && (
          <div className="htl-inner" style={{ width: totalWidth, height: containerHeight }}>

            {/* Spine */}
            <div
              className="htl-spine"
              style={{ top: spineY, left: H_PADDING, width: totalWidth - H_PADDING * 2 }}
            />

            {/* Nodes */}
            {trades.map((trade, i) => {
              const isBuy = trade.type === 'buy';
              const cx    = H_PADDING + i * NODE_SPACING;
              const above = i % 2 === 0;

              // Above cards: extend right (connector hits ~15% from left = bottom-left of card)
              // Below cards: extend left  (connector hits ~85% from left = top-right of card)
              const anchorFrac  = above ? 0.15 : 0.85;
              const naturalLeft = cx - anchorFrac * CARD_W;
              const clampedLeft = Math.max(0, Math.min(totalWidth - CARD_W, naturalLeft));
              const clampOffset = clampedLeft - naturalLeft;

              const hasSearch    = searchQuery.length > 0;
              const tradeIsMatch = hasSearch && matchIds.includes(trade.id);
              const tradeIsDim   = hasSearch && !tradeIsMatch;
              const tradeIsActive = hasSearch && matchIds.length > 0 &&
                trade.id === matchIds[activeMatchIdx % matchIds.length];

              return (
                <div
                  key={trade.id}
                  className={`htl-node htl-node--${trade.type}${hoveredId === trade.id ? ' htl-node--hovered' : ''}${tradeIsDim ? ' htl-node--dim' : ''}`}
                  style={{ left: cx, top: spineY }}
                  onMouseEnter={() => setHoveredId(trade.id)}
                  onMouseLeave={() => setHoveredId(null)}
                >
                  <div className={`htl-dot htl-dot--${trade.type}`}>
                    {isBuy ? <BuyIcon /> : <SellIcon />}
                  </div>
                  <div className={`htl-connector htl-connector--${above ? 'up' : 'down'} htl-connector--${trade.type}`} />
                  <TradeCard
                    trade={trade}
                    above={above}
                    clampOffset={clampOffset}
                    hovered={hoveredId === trade.id}
                    isMatch={tradeIsMatch}
                    isActive={tradeIsActive}
                    isDim={tradeIsDim}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Custom scrollbar */}
      <div className="htl-scrollbar" aria-hidden="true">
        <div
          className="htl-scrollbar__thumb"
          style={{ width: `${thumb.width * 100}%`, left: `${thumb.left * 100}%` }}
        />
      </div>
    </div>
  );
}
