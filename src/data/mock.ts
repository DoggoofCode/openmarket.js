import type {
  Instrument, Account, TradeEvent,
  PortfolioPoint, TradeMarker, HoldingRow,
} from '../types/portfolio';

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

// Geometric Brownian Motion price series (trading days only)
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

// ─── Instruments ───────────────────────────────────────────────────────────
export const INSTRUMENTS: Record<string, Instrument> = {
  FCNS: {
    id: 'FCNS', symbol: 'FCNS', name: 'FCNS',
    type: 'stock', currency: 'USD', exchange: 'NASDAQ',
  },
};

// ─── Accounts ──────────────────────────────────────────────────────────────
export const ACCOUNTS: Account[] = [
  { id: 'main', name: 'Main Brokerage', institution: 'Broker', type: 'brokerage' },
];

// ─── Trade events ──────────────────────────────────────────────────────────
export const TRADES: TradeEvent[] = [
  { id: 't1', date: '2024-01-15', instrumentId: 'FCNS', accountId: 'main', type: 'buy', quantity: 100, price: 10.00 },
];

// ─── Price histories ───────────────────────────────────────────────────────
const TODAY = new Date().toISOString().slice(0, 10);
const PORTFOLIO_START = '2024-01-15';

export const PRICE_HISTORIES: Record<string, Map<string, number>> = {
  FCNS: generatePrices('2024-01-15', TODAY, 10.00, 0.10, 0.30, 101),
};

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
export const TRADE_MARKERS: TradeMarker[] = TRADES.flatMap((tr) => {
  const pt = PORTFOLIO_HISTORY.find((p) => p.date === tr.date);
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
