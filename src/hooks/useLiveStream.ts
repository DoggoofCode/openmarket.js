import { useState, useEffect, useRef } from 'react';
import type { LivePrice } from './useLivePrices';

export function useLiveStream(enabled: boolean) {
  const [prices, setPrices] = useState<Record<string, LivePrice>>({});
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!enabled) {
      esRef.current?.close();
      esRef.current = null;
      setConnected(false);
      setPrices({});
      return;
    }

    // Vite's proxy closes SSE connections immediately (treats first flush as end-of-response).
    // In dev, connect directly to the API server to bypass the proxy.
    const base = import.meta.env.DEV ? 'http://localhost:3001' : '';
    const es = new EventSource(`${base}/api/live`);
    esRef.current = es;

    es.onopen = () => {
      setConnected(true);
      setError(null);
    };

    es.onmessage = (ev) => {
      try {
        const tick = JSON.parse(ev.data) as {
          id: string;
          price: number;
          changePercent: number;
          marketSession: number | null;
        };
        if (!tick.id || !tick.price) return;
        setPrices((prev) => ({
          ...prev,
          [tick.id]: {
            price: tick.price,
            // changePercent from Yahoo stream is in percentage points (e.g. 1.82 = +1.82%)
            // Outside market hours this is 0; the poll-based dayChangePct is used as fallback
            dayChangePct: tick.changePercent ?? 0,
          },
        }));
      } catch {
        // ignore malformed frames
      }
    };

    es.onerror = () => {
      setConnected(false);
      setError('Stream disconnected — retrying…');
      // EventSource retries automatically; we just reflect the state
    };

    return () => {
      es.close();
      esRef.current = null;
      setConnected(false);
    };
  }, [enabled]);

  return { prices, connected, error };
}
