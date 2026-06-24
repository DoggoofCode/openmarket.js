import { useState, useEffect, useCallback } from 'react';

export interface LivePrice {
  price: number;
  dayChangePct: number; // percentage points, e.g. 1.82 for +1.82%
}

export type MarketState = 'REGULAR' | 'PRE' | 'PREPRE' | 'POST' | 'POSTPOST' | 'CLOSED' | null;

export function sessionLabel(state: MarketState): string {
  if (!state || state === 'REGULAR') return 'Regular hours';
  if (state === 'PRE' || state === 'PREPRE') return 'Pre-market';
  if (state === 'POST' || state === 'POSTPOST') return 'After-hours';
  if (state === 'CLOSED') return 'Market closed';
  return 'Unknown';
}

export interface PriceSourceInfo {
  isLive: boolean;
  streamSymbols: Set<string>;
  marketState: MarketState;
}

// Equity IDs that match Yahoo Finance symbols directly
const EQUITY_IDS = ['AAPL', 'TSLA', 'NVDA', 'VOO', 'URTH', 'SNX', 'FCNS'];

export function useLivePrices(intervalMs = 30_000) {
  const [prices, setPrices] = useState<Record<string, LivePrice>>({});
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [marketState, setMarketState] = useState<MarketState>(null);
  const [apiDown, setApiDown] = useState(false);

  const fetchAll = useCallback(async () => {
    setSyncing(true);
    try {
      const results = await Promise.allSettled(
        EQUITY_IDS.map((id) =>
          fetch(`/api/quote/${encodeURIComponent(id)}`).then((r) => r.json())
        )
      );

      const next: Record<string, LivePrice> = {};
      EQUITY_IDS.forEach((id, i) => {
        const r = results[i];
        if (r.status === 'fulfilled' && r.value?.regularMarketPrice != null) {
          // yahoo-finance2 returns regularMarketChangePercent already in percentage points (-0.97 = -0.97%)
          next[id] = {
            price: r.value.regularMarketPrice,
            dayChangePct: r.value.regularMarketChangePercent ?? 0,
          };
        }
      });

      if (Object.keys(next).length > 0) {
        setPrices(next);
        setLastSync(new Date());
        setApiDown(false);
        // All quotes share the same marketState; read from the first successful result
        const firstResult = results.find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<{ marketState?: string }> | undefined;
        if (firstResult?.value?.marketState) {
          setMarketState(firstResult.value.marketState as MarketState);
        }
      } else {
        // All fetches returned no usable data — API is unreachable or down
        setApiDown(true);
      }
    } catch {
      setApiDown(true);
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const id = setInterval(fetchAll, intervalMs);
    return () => clearInterval(id);
  }, [fetchAll, intervalMs]);

  return { prices, lastSync, syncing, marketState, apiDown, refresh: fetchAll };
}
