import { useState, useEffect } from 'react';
import type { NewsItem } from '../data/mockNews';

export function useInstrumentNews(symbol: string | undefined, skip: boolean) {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (skip || !symbol) return;
    let cancelled = false;
    setLoading(true);
    setNews([]);
    fetch(`/api/news/${encodeURIComponent(symbol)}`)
      .then((r) => r.json())
      .then((data: unknown) => {
        if (!cancelled && Array.isArray(data)) setNews(data as NewsItem[]);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [symbol, skip]);

  return { news, loading };
}
