import { useState, useEffect } from 'react';
import { INSTRUMENTS, PRICE_HISTORIES, TRADES } from '../data/mock';
import type { PortfolioPoint, TradeEvent } from '../types/portfolio';

// ── Constants ──────────────────────────────────────────────────────────────
// Fetch real data from this date (covers all current trades from 2021-05-03)
const FETCH_FROM = '2021-01-01';
const TODAY       = new Date().toISOString().slice(0, 10);
const CACHE_TTL   = 15 * 60 * 1000; // 15 min

// Instrument IDs that have a direct Yahoo Finance equity / ETF ticker
const LIVE_CAPABLE = new Set(
  Object.keys(INSTRUMENTS).filter(
    id => INSTRUMENTS[id].type === 'stock' || INSTRUMENTS[id].type === 'etf',
  ),
);

// ── Module-level price cache ───────────────────────────────────────────────
// Keyed by symbol. Values are carry-forward maps (date → adjusted close).
// Persists across component mount/unmount; expires after CACHE_TTL.
interface CacheEntry {
  ts:     number;
  prices: Map<string, number>; // trading day ISO date → close price
}
const priceCache = new Map<string, CacheEntry>();

// ── Core helpers ───────────────────────────────────────────────────────────

/**
 * Fetch daily closing prices from the local API proxy.
 * Fills gaps (trading holidays) by carrying the last known price forward so
 * the resulting Map has an entry for every weekday between FETCH_FROM and TODAY.
 */
async function fetchRealHistory(symbol: string): Promise<Map<string, number>> {
  const url = `/api/history/${encodeURIComponent(symbol)}?period1=${FETCH_FROM}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${symbol}`);

  const json = await res.json() as { quotes: Array<{ date: string; close: number }> };
  const sorted = (json.quotes ?? [])
    .filter(q => q.close != null)
    .map(q => ({ date: q.date, close: Math.round(q.close * 100) / 100 }))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (sorted.length === 0) return new Map();

  // Build carry-forward map: every weekday gets either the actual close or the
  // previous trading day's close (handles market holidays seamlessly).
  const result = new Map<string, number>();
  let lastPrice = sorted[0].close;
  let qi = 0;

  const cur = new Date(FETCH_FROM + 'T00:00:00Z');
  const end = new Date(TODAY     + 'T00:00:00Z');

  while (cur <= end) {
    const d = cur.toISOString().slice(0, 10);
    while (qi < sorted.length && sorted[qi].date <= d) {
      lastPrice = sorted[qi].close;
      qi++;
    }
    if (cur.getUTCDay() !== 0 && cur.getUTCDay() !== 6) {
      result.set(d, lastPrice);
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  return result;
}

/**
 * Compute a portfolio value series from trades and per-instrument price maps.
 *
 * @param instrumentIds - The instruments to include (portfolio scope or all).
 * @param trades        - All trade events (filtered to instrumentIds here).
 * @param priceData     - Map from instrumentId → (date → price).
 */
export function computePortfolioHistory(
  instrumentIds: string[],
  trades:        TradeEvent[],
  priceData:     Record<string, Map<string, number>>,
): PortfolioPoint[] {
  const idSet = new Set(instrumentIds);

  const pfTrades = trades
    .filter(t => idSet.has(t.instrumentId))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (pfTrades.length === 0) return [];

  const startDate = pfTrades[0].date;
  const positions: Record<string, Record<string, number>> = {};
  let ti = 0;
  const points: PortfolioPoint[] = [];

  const cur = new Date(startDate + 'T00:00:00Z');
  const end = new Date(TODAY     + 'T00:00:00Z');

  while (cur <= end) {
    if (cur.getUTCDay() !== 0 && cur.getUTCDay() !== 6) {
      const d = cur.toISOString().slice(0, 10);

      // Apply any trades that settled on or before this day
      while (ti < pfTrades.length && pfTrades[ti].date <= d) {
        const tr = pfTrades[ti];
        positions[tr.instrumentId]              ??= {};
        positions[tr.instrumentId][tr.accountId] ??= 0;
        positions[tr.instrumentId][tr.accountId]  +=
          tr.type === 'buy' ? tr.quantity : -tr.quantity;
        ti++;
      }

      // Sum mark-to-market value of all open positions
      let total = 0;
      for (const id of idSet) {
        const accts = positions[id];
        if (!accts) continue;
        const qty = Object.values(accts).reduce((s, q) => s + q, 0);
        if (qty <= 0) continue;
        const price = priceData[id]?.get(d) ?? 0;
        total += qty * price;
      }

      points.push({ date: d, ts: cur.getTime(), value: Math.round(total * 100) / 100 });
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  return points;
}

// ── Hook ───────────────────────────────────────────────────────────────────

export interface PortfolioHistoryResult {
  history:  PortfolioPoint[];
  loading:  boolean;
  error:    string | null;
  /** true when at least one instrument's history came from the live API */
  isReal:   boolean;
}

/**
 * usePortfolioHistory
 *
 * Fetches real historical daily closes for each equity/ETF in the set from the
 * local `/api/history/:symbol` proxy (which in turn calls yahoo-finance2).
 * Fixed-income instruments that have no direct exchange ticker fall back to the
 * GBM price simulation already in PRICE_HISTORIES.
 *
 * Results are cached for CACHE_TTL (15 min) so switching between portfolios
 * that share instruments (e.g. AAPL in two portfolios) does not re-fetch.
 *
 * @param instrumentIds - The instrument IDs whose trades contribute to this history.
 */
export function usePortfolioHistory(instrumentIds: string[]): PortfolioHistoryResult {
  const [result, setResult] = useState<PortfolioHistoryResult>({
    history: [],
    loading: false,
    error:   null,
    isReal:  false,
  });

  // Stable primitive dependency — avoids array-reference churn
  const depsKey = [...instrumentIds].sort().join(',');

  useEffect(() => {
    if (instrumentIds.length === 0) {
      setResult({ history: [], loading: false, error: null, isReal: false });
      return;
    }

    let cancelled = false;
    setResult(prev => ({ ...prev, loading: true, error: null }));

    (async () => {
      const priceData: Record<string, Map<string, number>> = {};
      let hasRealData = false;

      // Fetch all live-capable instruments in parallel; bonds use GBM fallback
      await Promise.allSettled(
        instrumentIds.map(async (id) => {
          if (!LIVE_CAPABLE.has(id)) {
            // Bond / fixed-income: use the GBM price map already in memory
            priceData[id] = PRICE_HISTORIES[id] ?? new Map();
            return;
          }

          const symbol = INSTRUMENTS[id]?.symbol ?? id;
          const cached = priceCache.get(symbol);

          if (cached && Date.now() - cached.ts < CACHE_TTL) {
            priceData[id] = cached.prices;
            hasRealData = true;
            return;
          }

          try {
            const prices = await fetchRealHistory(symbol);
            if (prices.size > 0) {
              priceCache.set(symbol, { ts: Date.now(), prices });
              priceData[id] = prices;
              hasRealData = true;
            } else {
              // API returned no data — fall back to GBM
              priceData[id] = PRICE_HISTORIES[id] ?? new Map();
            }
          } catch {
            // Network / API error — fall back to GBM silently
            priceData[id] = PRICE_HISTORIES[id] ?? new Map();
          }
        }),
      );

      if (cancelled) return;

      const history = computePortfolioHistory(instrumentIds, TRADES, priceData);
      setResult({ history, loading: false, error: null, isReal: hasRealData });
    })();

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depsKey]);

  return result;
}
