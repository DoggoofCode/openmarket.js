import type {
  Instrument, Account, TradeEvent,
  PortfolioPoint, TradeMarker, HoldingRow,
} from '../types/portfolio';
import userData from './userData.json';

// ─── User data (loaded from userData.json — swap the file to change portfolios) ──
export const INSTRUMENTS: Record<string, Instrument> =
  userData.instruments as Record<string, Instrument>;

export const ACCOUNTS: Account[] = userData.accounts as Account[];

export const TRADES: TradeEvent[] = userData.trades as TradeEvent[];

// ─── Seeded RNG (Mulberry32) ───────────────────────────────────────────────
function mulberry32(seed: number): () => number {
  let s = seed;
  return function () {
    s |= 0;
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Box-Muller: uniform → standard normal
function stdNormal(rand: () => number): number {
  const u1 = Math.max(rand(), 1e-10);
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// Geometric Brownian Motion price series (trading days only).
// Used only for the portfolio history chart — current prices always come from the API.
function generatePrices(
  startDate: string,
  endDate: string,
  startPrice: number,
  annualDrift: number,
  annualVol: number,
  seed: number,
): Map<string, number> {
  const rand = mulberry32(seed);
  const prices = new Map<string, number>();
  const dt = 1 / 252;

  let price = startPrice;
  const cur = new Date(startDate + 'T00:00:00Z');
  const end = new Date(endDate + 'T00:00:00Z');

  while (cur <= end) {
    if (cur.getUTCDay() !== 0 && cur.getUTCDay() !== 6) {
      prices.set(cur.toISOString().slice(0, 10), Math.round(price * 100) / 100);
      const z = stdNormal(rand);
      price *= Math.exp(
        (annualDrift - 0.5 * annualVol ** 2) * dt + annualVol * Math.sqrt(dt) * z
      );
      price = Math.max(price, 0.01);
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  return prices;
}

// ─── GBM simulation parameters (internal — not user data) ──────────────────
// Drift and volatility are approximate annualised estimates for fallback charts.
// The live Yahoo Finance API replaces these for all equity/ETF instruments.
const GBM_PARAMS: Record<string, { drift: number; vol: number; seed: number }> = {
  AAPL:   { drift: 0.12,  vol: 0.28, seed: 101 },
  TSLA:   { drift: 0.04,  vol: 0.60, seed: 202 },
  NVDA:   { drift: 0.40,  vol: 0.55, seed: 303 },
  VOO:    { drift: 0.10,  vol: 0.18, seed: 404 },
  URTH:   { drift: 0.08,  vol: 0.16, seed: 505 },
  UST425: { drift: 0.003, vol: 0.04, seed: 606 },
  DEB25:  { drift: 0.002, vol: 0.05, seed: 707 },
  SNX:    { drift: 0.08,  vol: 0.25, seed: 808 },
};

// ─── Price histories (GBM simulation — chart only; live API overrides current prices) ──
const TODAY = new Date().toISOString().slice(0, 10);

// Derive startDate and startPrice from the first trade per instrument so that
// adding new instruments to userData.json automatically gets a GBM fallback.
function buildPriceHistories(): Record<string, Map<string, number>> {
  const firstTrade = new Map<string, TradeEvent>();
  for (const tr of TRADES) {
    const existing = firstTrade.get(tr.instrumentId);
    if (!existing || tr.date < existing.date) firstTrade.set(tr.instrumentId, tr);
  }

  const result: Record<string, Map<string, number>> = {};
  for (const [id, params] of Object.entries(GBM_PARAMS)) {
    const ft = firstTrade.get(id);
    if (!ft) continue;
    result[id] = generatePrices(ft.date, TODAY, ft.price, params.drift, params.vol, params.seed);
  }
  return result;
}

export const PRICE_HISTORIES: Record<string, Map<string, number>> = buildPriceHistories();

const PORTFOLIO_START = [...TRADES].sort((a, b) => a.date.localeCompare(b.date))[0]?.date ?? TODAY;

// ─── Filtered portfolio history (for per-portfolio detail charts) ──────────
export function buildPortfolioValueHistory(instrumentIds: string[]): PortfolioPoint[] {
  const idSet = new Set(instrumentIds);
  const pfTrades = TRADES.filter((t) => idSet.has(t.instrumentId))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (pfTrades.length === 0) return [];

  const startDate = pfTrades[0].date;
  const positions: Record<string, Record<string, number>> = {};
  let ti = 0;
  const points: PortfolioPoint[] = [];

  const cur = new Date(startDate + 'T00:00:00Z');
  const end = new Date(TODAY + 'T00:00:00Z');

  while (cur <= end) {
    if (cur.getUTCDay() !== 0 && cur.getUTCDay() !== 6) {
      const d = cur.toISOString().slice(0, 10);
      while (ti < pfTrades.length && pfTrades[ti].date <= d) {
        const tr = pfTrades[ti];
        positions[tr.instrumentId] ??= {};
        positions[tr.instrumentId][tr.accountId] ??= 0;
        positions[tr.instrumentId][tr.accountId] +=
          tr.type === 'buy' ? tr.quantity : -tr.quantity;
        ti++;
      }
      let total = 0;
      for (const id of idSet) {
        const accts = positions[id];
        if (!accts) continue;
        const qty = Object.values(accts).reduce((s, q) => s + q, 0);
        if (qty <= 0) continue;
        total += qty * (PRICE_HISTORIES[id]?.get(d) ?? 0);
      }
      points.push({ date: d, ts: cur.getTime(), value: Math.round(total * 100) / 100 });
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return points;
}

// ─── Portfolio value history ───────────────────────────────────────────────
function buildPortfolioHistory(): PortfolioPoint[] {
  const sorted = [...TRADES].sort((a, b) => a.date.localeCompare(b.date));
  const positions: Record<string, Record<string, number>> = {};
  let ti = 0;
  const points: PortfolioPoint[] = [];

  const cur = new Date(PORTFOLIO_START + 'T00:00:00Z');
  const end = new Date(TODAY + 'T00:00:00Z');

  while (cur <= end) {
    if (cur.getUTCDay() !== 0 && cur.getUTCDay() !== 6) {
      const d = cur.toISOString().slice(0, 10);

      while (ti < sorted.length && sorted[ti].date <= d) {
        const tr = sorted[ti];
        positions[tr.instrumentId] ??= {};
        positions[tr.instrumentId][tr.accountId] ??= 0;
        positions[tr.instrumentId][tr.accountId] +=
          tr.type === 'buy' ? tr.quantity : -tr.quantity;
        ti++;
      }

      let total = 0;
      for (const [id, accts] of Object.entries(positions)) {
        const qty = Object.values(accts).reduce((s, q) => s + q, 0);
        if (qty <= 0) continue;
        total += qty * (PRICE_HISTORIES[id]?.get(d) ?? 0);
      }

      points.push({ date: d, ts: cur.getTime(), value: Math.round(total * 100) / 100 });
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  return points;
}

export const PORTFOLIO_HISTORY: PortfolioPoint[] = buildPortfolioHistory();

// ─── Trade markers — mapped to portfolio value on trade date ───────────────
export function buildTradeMarkersFromHistory(history: PortfolioPoint[]): TradeMarker[] {
  const byDate = new Map(history.map(p => [p.date, p]));
  return TRADES.flatMap((tr) => {
    const pt = byDate.get(tr.date);
    if (!pt) return [];
    return [{
      tradeId:          tr.id,
      ts:               new Date(tr.date + 'T00:00:00Z').getTime(),
      portfolioValue:   pt.value,
      type:             tr.type,
      accountId:        tr.accountId,
      instrumentSymbol: INSTRUMENTS[tr.instrumentId]?.symbol ?? tr.instrumentId,
      quantity:         tr.quantity,
      price:            tr.price,
    }];
  });
}

export const TRADE_MARKERS: TradeMarker[] = buildTradeMarkersFromHistory(PORTFOLIO_HISTORY);

// ─── Current holdings with P&L ─────────────────────────────────────────────
function buildHoldings(prevTradingDay: string | undefined): HoldingRow[] {
  const posMap: Record<string, Record<string, { qty: number; costBasis: number }>> = {};

  for (const tr of TRADES) {
    posMap[tr.instrumentId] ??= {};
    posMap[tr.instrumentId][tr.accountId] ??= { qty: 0, costBasis: 0 };
    const pos = posMap[tr.instrumentId][tr.accountId];

    if (tr.type === 'buy') {
      const newQty = pos.qty + tr.quantity;
      pos.costBasis = (pos.costBasis * pos.qty + tr.price * tr.quantity) / newQty;
      pos.qty = newQty;
    } else {
      pos.qty -= tr.quantity;
    }
  }

  const rows: HoldingRow[] = [];

  for (const [instrId, acctMap] of Object.entries(posMap)) {
    const instr = INSTRUMENTS[instrId];
    if (!instr) continue;
    const priceMap = PRICE_HISTORIES[instrId];

    for (const [acctId, pos] of Object.entries(acctMap)) {
      if (pos.qty <= 0) continue;

      const currentPrice   = priceMap?.get(TODAY) ?? 0;
      const prevPrice      = prevTradingDay ? (priceMap?.get(prevTradingDay) ?? currentPrice) : currentPrice;
      const dayChangePct   = prevPrice > 0 ? ((currentPrice - prevPrice) / prevPrice) * 100 : 0;
      const totalReturnPct = pos.costBasis > 0 ? ((currentPrice - pos.costBasis) / pos.costBasis) * 100 : 0;

      rows.push({
        instrumentId:  instrId,
        accountId:     acctId,
        symbol:        instr.symbol,
        name:          instr.name,
        type:          instr.type,
        currency:      instr.currency,
        quantity:      pos.qty,
        currentPrice,
        avgCostBasis:   Math.round(pos.costBasis * 100) / 100,
        dayChangePct:   Math.round(dayChangePct * 100) / 100,
        totalReturnPct: Math.round(totalReturnPct * 100) / 100,
        marketValue:    Math.round(pos.qty * currentPrice * 100) / 100,
        couponRate:    instr.couponRate,
        maturityDate:  instr.maturityDate,
      });
    }
  }

  return rows.sort((a, b) => b.marketValue - a.marketValue);
}

const prevTradingDay = PORTFOLIO_HISTORY[PORTFOLIO_HISTORY.length - 2]?.date;
export const HOLDINGS: HoldingRow[] = buildHoldings(prevTradingDay);

export const TOTAL_PORTFOLIO_VALUE =
  Math.round(HOLDINGS.reduce((s, h) => s + h.marketValue, 0) * 100) / 100;

export const TOTAL_DAY_CHANGE_PCT = (() => {
  const last = PORTFOLIO_HISTORY[PORTFOLIO_HISTORY.length - 1]?.value ?? 0;
  const prev = PORTFOLIO_HISTORY[PORTFOLIO_HISTORY.length - 2]?.value ?? last;
  return prev > 0 ? Math.round(((last - prev) / prev) * 10000) / 100 : 0;
})();
