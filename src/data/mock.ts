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

// ─── Instruments ───────────────────────────────────────────────────────────
export const INSTRUMENTS: Record<string, Instrument> = {
  AAPL: {
    id: 'AAPL', symbol: 'AAPL', name: 'Apple Inc.',
    type: 'stock', currency: 'USD', exchange: 'NASDAQ',
  },
  TSLA: {
    id: 'TSLA', symbol: 'TSLA', name: 'Tesla Inc.',
    type: 'stock', currency: 'USD', exchange: 'NASDAQ',
  },
  NVDA: {
    id: 'NVDA', symbol: 'NVDA', name: 'NVIDIA Corp.',
    type: 'stock', currency: 'USD', exchange: 'NASDAQ',
  },
  VOO: {
    id: 'VOO', symbol: 'VOO', name: 'Vanguard S&P 500 ETF',
    type: 'etf', currency: 'USD', exchange: 'NYSE Arca',
  },
  URTH: {
    id: 'URTH', symbol: 'URTH', name: 'iShares MSCI World ETF',
    type: 'etf', currency: 'USD', exchange: 'NYSE Arca',
  },
  UST425: {
    id: 'UST425', symbol: 'UST 4.25%', name: 'US Treasury 4.25% 2027',
    type: 'fixed-coupon', currency: 'USD',
    couponRate: 4.25, maturityDate: '2027-11-15',
  },
  DEB25: {
    id: 'DEB25', symbol: 'DE 2.5%', name: 'German Bund 2.5% 2028',
    type: 'fixed-coupon', currency: 'EUR',
    couponRate: 2.5, maturityDate: '2028-08-15',
  },
  SNX: {
    id: 'SNX', symbol: 'SNX', name: 'TD SYNNEX Corp.',
    type: 'stock', currency: 'USD', exchange: 'NYSE',
  },

};

// ─── Accounts ──────────────────────────────────────────────────────────────
export const ACCOUNTS: Account[] = [
  { id: 'fidelity', name: 'Fidelity Brokerage', institution: 'Fidelity', type: 'brokerage' },
  { id: 'vanguard', name: 'Vanguard ISA',        institution: 'Vanguard', type: 'isa'       },
  { id: 'ibkr',     name: 'Interactive Brokers', institution: 'IBKR',     type: 'pension'   },
];

// ─── Trade events ──────────────────────────────────────────────────────────
export const TRADES: TradeEvent[] = [
  { id: 't1',  date: '2021-05-03', instrumentId: 'VOO',    accountId: 'vanguard', type: 'buy',  quantity: 30,  price: 384.44 },
  { id: 't2',  date: '2022-03-15', instrumentId: 'AAPL',   accountId: 'fidelity', type: 'buy',  quantity: 50,  price: 155.09 },
  { id: 't3',  date: '2022-07-01', instrumentId: 'URTH',   accountId: 'vanguard', type: 'buy',  quantity: 25,  price: 107.76 },
  { id: 't4',  date: '2022-09-20', instrumentId: 'AAPL',   accountId: 'fidelity', type: 'buy',  quantity: 30,  price: 156.90 },
  { id: 't5',  date: '2022-10-17', instrumentId: 'VOO',    accountId: 'vanguard', type: 'buy',  quantity: 20,  price: 337.00 },
  { id: 't6',  date: '2023-01-10', instrumentId: 'TSLA',   accountId: 'ibkr',     type: 'buy',  quantity: 20,  price: 118.85 },
  { id: 't7',  date: '2023-06-01', instrumentId: 'NVDA',   accountId: 'fidelity', type: 'buy',  quantity: 15,  price: 39.77  },
  { id: 't8',  date: '2023-09-15', instrumentId: 'UST425', accountId: 'vanguard', type: 'buy',  quantity: 500, price: 97.80  },
  { id: 't9',  date: '2024-01-15', instrumentId: 'NVDA',   accountId: 'fidelity', type: 'buy',  quantity: 10,  price: 54.71  },
  { id: 't10', date: '2024-02-15', instrumentId: 'TSLA',   accountId: 'ibkr',     type: 'sell', quantity: 10,  price: 200.45 },
  { id: 't11', date: '2024-03-20', instrumentId: 'DEB25',  accountId: 'ibkr',     type: 'buy',  quantity: 300, price: 99.00  },
  { id: 't12', date: '2025-07-10', instrumentId: 'NVDA',   accountId: 'fidelity', type: 'buy',  quantity: 5,   price: 164.10 },
  { id: 't13', date: '2025-07-10', instrumentId: 'SNX',    accountId: 'fidelity', type: 'buy',  quantity: 30,  price: 142.38 },
];

// ─── Price histories (GBM simulation — chart only; live API overrides current prices) ──
const TODAY = new Date().toISOString().slice(0, 10);
const PORTFOLIO_START = '2021-05-03';

export const PRICE_HISTORIES: Record<string, Map<string, number>> = {
  AAPL:   generatePrices('2022-03-15', TODAY,  155.09, 0.12,  0.28, 101),
  TSLA:   generatePrices('2023-01-10', TODAY,  118.85, 0.04,  0.60, 202),
  NVDA:   generatePrices('2023-06-01', TODAY,   39.77, 0.40,  0.55, 303),
  VOO:    generatePrices('2021-05-03', TODAY,  384.44, 0.10,  0.18, 404),
  URTH:   generatePrices('2022-07-01', TODAY,  107.76, 0.08,  0.16, 505),
  UST425: generatePrices('2023-09-15', TODAY,   97.80, 0.003, 0.04, 606),
  DEB25:  generatePrices('2024-03-20', TODAY,   99.00, 0.002, 0.05, 707),
  SNX:    generatePrices('2025-07-10', TODAY,  142.38, 0.08,  0.25, 808),
};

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
