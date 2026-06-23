import { useState, useEffect, useCallback } from 'react';

export interface LivePrice {
  price: number;
  dayChangePct: number; // percentage points, e.g. 1.82 for +1.82%
}

// Equity IDs that match Yahoo Finance symbols directly
const EQUITY_IDS = ['AAPL', 'TSLA', 'NVDA', 'VOO', 'URTH'];

export function useLivePrices(intervalMs = 30_000) {
  const [prices, setPrices] = useState<Record<string, LivePrice>>({});
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [syncing, setSyncing] = useState(false);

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
          // yahoo-finance2 returns regularMarketChangePercent as a decimal (0.0182 = 1.82%)
          next[id] = {
            price: r.value.regularMarketPrice,
            dayChangePct: (r.value.regularMarketChangePercent ?? 0) * 100,
          };
        }
      });

      if (Object.keys(next).length > 0) {
        setPrices(next);
        setLastSync(new Date());
      }
    } catch {
      // retain previous prices on network failure
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const id = setInterval(fetchAll, intervalMs);
    return () => clearInterval(id);
  }, [fetchAll, intervalMs]);

  return { prices, lastSync, syncing, refresh: fetchAll };
}
