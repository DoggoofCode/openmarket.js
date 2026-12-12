import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'url';
import path from 'path';
import https from 'node:https';
import WebSocket from 'ws';
import protobuf from 'protobufjs';
import fetch from 'node-fetch';
import { CookieJar } from 'tough-cookie';
import YahooFinance from 'yahoo-finance2';
import { Readability } from '@mozilla/readability';
import { JSDOM } from 'jsdom';
import { articleId, upsertArticle, getArticlesBySymbol, getArticleById, getExistingIds, getFinnhubLinkMap } from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const yf = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
const app = express();
app.use(cors());

// ─── Protobuf schema ──────────────────────────────────────────────────────────
const protoPath = path.join(__dirname, 'yahoo_pricing.proto');
const root = await protobuf.load(protoPath);
const PricingData = root.lookupType('PricingData');

// ─── Live stream state ────────────────────────────────────────────────────────
const SYMBOLS = ['AAPL', 'TSLA', 'NVDA', 'VOO', 'URTH', 'SNX'];
const SSE_CLIENTS = new Set();        // active browser EventSource connections
const lastTicks = new Map();          // symbol → most recent tick (replayed on connect)
let yahooWs = null;                   // single upstream Yahoo WS
let cookieJar = new CookieJar();
let reconnectTimer = null;
let isConnecting = false;

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// Boot a Yahoo Finance session cookie so the WS handshake is accepted
async function fetchYahooCookies() {
  try {
    // fc.yahoo.com sets the A3 auth cookie required by the WS streamer;
    // finance.yahoo.com stopped setting cookies (requires JS execution now).
    const res = await fetch('https://fc.yahoo.com', {
      headers: { 'User-Agent': UA },
    });
    const setCookieHeaders = res.headers.raw()['set-cookie'] ?? [];
    for (const c of setCookieHeaders) {
      await cookieJar.setCookie(c, 'https://finance.yahoo.com');
    }
    console.log('[stream] Fetched Yahoo cookies');
  } catch (e) {
    console.warn('[stream] Cookie fetch failed:', e.message);
  }
}

function cookieStringForYahoo() {
  return cookieJar.getCookiesSync('https://finance.yahoo.com')
    .map((c) => `${c.key}=${c.value}`)
    .join('; ');
}

function broadcastTick(tick) {
  lastTicks.set(tick.id, tick);
  const data = `data: ${JSON.stringify(tick)}\n\n`;
  for (const client of SSE_CLIENTS) {
    try { client.write(data); } catch { SSE_CLIENTS.delete(client); }
  }
}

function scheduleReconnect(ms = 5000) {
  if (reconnectTimer) return;
  console.log(`[stream] Reconnecting in ${ms / 1000}s…`);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectYahooStream();
  }, ms);
}

async function connectYahooStream() {
  if (isConnecting || (yahooWs && yahooWs.readyState === WebSocket.OPEN)) return;
  isConnecting = true;

  await fetchYahooCookies();

  const cookies = cookieStringForYahoo();
  const ws = new WebSocket('wss://streamer.finance.yahoo.com/', {
    headers: {
      'User-Agent': UA,
      'Origin': 'https://finance.yahoo.com',
      'Cookie': cookies,
    },
  });

  ws.on('open', () => {
    isConnecting = false;
    yahooWs = ws;
    console.log('[stream] Connected to Yahoo streamer');
    ws.send(JSON.stringify({ subscribe: SYMBOLS }));
    console.log('[stream] Subscribed to', SYMBOLS.join(', '));
  });

  ws.on('message', (data) => {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    console.log(`[stream] Raw frame: ${buf.length} bytes — 0x${buf.slice(0, 4).toString('hex')}`);

    try {
      let decoded;
      try {
        decoded = PricingData.decode(buf);
      } catch {
        decoded = PricingData.decode(Buffer.from(buf.toString(), 'base64'));
      }

      const msg = PricingData.toObject(decoded, { defaults: false });
      if (!msg.id || !msg.price) {
        console.log('[stream] Frame decoded but no id/price — skipping');
        return;
      }

      console.log(`[stream] Tick: ${msg.id} $${msg.price.toFixed(2)}`);
      broadcastTick({
        id: msg.id,
        price: msg.price,
        change: msg.change ?? 0,
        changePercent: msg.changePercent ?? 0,
        dayHigh: msg.dayHigh ?? null,
        dayLow: msg.dayLow ?? null,
        dayVolume: msg.dayVolume ?? null,
        marketSession: msg.marketSession ?? null,
        time: Date.now(),
      });
    } catch (e) {
      console.log('[stream] Decode error:', e.message, '— raw:', buf.slice(0, 16).toString('hex'));
    }
  });

  ws.on('close', (code) => {
    isConnecting = false;
    yahooWs = null;
    console.log(`[stream] Yahoo WS closed (${code}), will reconnect`);
    scheduleReconnect(code === 1000 ? 10_000 : 5_000);
  });

  ws.on('error', (e) => {
    isConnecting = false;
    console.error('[stream] Yahoo WS error:', e.message);
    ws.terminate();
    scheduleReconnect(8_000);
  });
}

// ─── SSE endpoint ─────────────────────────────────────────────────────────────
app.get('/api/live', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  res.write(': connected\n\n');

  // Replay last known tick for each symbol so the client has values immediately
  for (const tick of lastTicks.values()) {
    res.write(`data: ${JSON.stringify(tick)}\n\n`);
  }

  SSE_CLIENTS.add(res);
  console.log(`[stream] SSE client connected (${SSE_CLIENTS.size} total, ${lastTicks.size} cached ticks replayed)`);

  // Spin up the Yahoo WS if no one else has yet
  connectYahooStream();

  req.on('close', () => {
    SSE_CLIENTS.delete(res);
    console.log(`[stream] SSE client disconnected (${SSE_CLIENTS.size} remaining)`);
  });
});

// Keep SSE connections alive with a ping every 20s
setInterval(() => {
  for (const client of SSE_CLIENTS) {
    try { client.write(': ping\n\n'); } catch { SSE_CLIENTS.delete(client); }
  }
}, 20_000);

// Keep Yahoo WS alive — some servers drop idle connections
setInterval(() => {
  if (yahooWs && yahooWs.readyState === WebSocket.OPEN) {
    yahooWs.ping();
    console.log('[stream] Sent keepalive ping to Yahoo WS');
  } else if (!isConnecting && !reconnectTimer) {
    console.log('[stream] Yahoo WS not open — triggering reconnect');
    connectYahooStream();
  }
}, 30_000);

// ─── Debug status endpoint ────────────────────────────────────────────────────
app.get('/api/stream-status', (_req, res) => {
  const stateNames = ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'];
  res.json({
    yahooWs: yahooWs ? stateNames[yahooWs.readyState] : 'null',
    isConnecting,
    reconnectPending: !!reconnectTimer,
    sseClients: SSE_CLIENTS.size,
    symbols: SYMBOLS,
    cachedTicks: Object.fromEntries(
      [...lastTicks.entries()].map(([id, t]) => [id, t.price])
    ),
  });
});

// ─── Existing REST endpoints ──────────────────────────────────────────────────
app.get('/api/history/:symbol', async (req, res) => {
  const { symbol } = req.params;
  const { period1 } = req.query;
  try {
    const result = await yf.chart(symbol, {
      period1: period1 || '2020-01-01',
      period2: new Date().toISOString().slice(0, 10),
      interval: '1d',
    });
    const quotes = (result.quotes ?? []).map((q) => ({
      date: q.date instanceof Date ? q.date.toISOString().slice(0, 10) : String(q.date).slice(0, 10),
      close: q.close ?? null,
    })).filter((q) => q.close !== null);
    res.json({ symbol, quotes });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/quote/:symbol', async (req, res) => {
  const { symbol } = req.params;
  try {
    const result = await yf.quote(symbol);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Finnhub company news ─────────────────────────────────────────────────────
const FINNHUB_API_KEY = process.env.FINNHUB_API_KEY ?? '';
const newsCache = new Map(); // symbol → { ts, articles }
const NEWS_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// Symbols that have real Finnhub news (excludes synthetic fixed-income: UST425, DEB25)
const SCRAPEABLE_SYMBOLS = ['AAPL', 'TSLA', 'NVDA', 'VOO', 'URTH', 'SNX'];

app.get('/api/news/:symbol', async (req, res) => {
  const { symbol } = req.params;

  if (!FINNHUB_API_KEY) {
    return res.status(503).json({ error: 'FINNHUB_API_KEY not configured' });
  }

  const cached = newsCache.get(symbol);
  if (cached && Date.now() - cached.ts < NEWS_CACHE_TTL) {
    const linkMap = getFinnhubLinkMap(symbol);
    return res.json(cached.articles.map(a => {
      const db = linkMap.get(a.link);
      return { ...a, articleId: db?.id ?? null, publisher: publisherFromUrl(db?.fullArticleLink) ?? a.publisher };
    }));
  }

  try {
    const to   = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const url = new URL('https://finnhub.io/api/v1/company-news');
    url.searchParams.set('symbol', symbol);
    url.searchParams.set('from', from);
    url.searchParams.set('to', to);
    url.searchParams.set('token', FINNHUB_API_KEY);

    const r = await fetch(url.toString());
    const data = await r.json();

    if (!Array.isArray(data)) {
      throw new Error(data.error ?? 'finnhub error');
    }

    const linkMap = getFinnhubLinkMap(symbol);

    const articles = data
      .slice(0, 40)
      .map((item) => {
        const db = linkMap.get(item.url ?? '');
        return {
          id: String(item.id),
          title: item.headline ?? '',
          publisher: publisherFromUrl(db?.fullArticleLink) ?? item.source ?? '',
          publishedAt: item.datetime * 1000,
          link: item.url ?? '',
          summary: item.summary || undefined,
          thumbnail: item.image || null,
          dataSource: 'finnhub',
          articleId: db?.id ?? null,
        };
      });

    newsCache.set(symbol, { ts: Date.now(), articles });
    // Background scrape — don't block the news response
    triggerScrape(symbol).catch(e => console.warn('[news] bg scrape failed:', symbol, e.message));
    res.json(articles);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Article scraper ──────────────────────────────────────────────────────────
const SCRAPE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const PUBLISHER_DOMAIN_MAP = {
  'seekingalpha.com':    'Seeking Alpha',
  'reuters.com':         'Reuters',
  'bloomberg.com':       'Bloomberg',
  'marketwatch.com':     'MarketWatch',
  'cnbc.com':            'CNBC',
  'wsj.com':             'Wall Street Journal',
  'ft.com':              'Financial Times',
  'barrons.com':         "Barron's",
  'thestreet.com':       'The Street',
  'fool.com':            'Motley Fool',
  'zacks.com':           'Zacks',
  'investopedia.com':    'Investopedia',
  'businessinsider.com': 'Business Insider',
  'fortune.com':         'Fortune',
  'forbes.com':          'Forbes',
  'finance.yahoo.com':   'Yahoo Finance',
  'yahoo.com':           'Yahoo Finance',
};

function publisherFromUrl(url) {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return PUBLISHER_DOMAIN_MAP[host] ?? null;
  } catch { return null; }
}

// https GET that follows redirects and accepts oversized headers (Yahoo Finance issue)
function httpsGet(url, headers = {}, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const options = {
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      headers,
      maxHeaderSize: 65536,
    };
    const req = https.get(options, res => {
      if (maxRedirects > 0 && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const next = new URL(res.headers.location, url).toString();
        res.resume();
        resolve(httpsGet(next, headers, maxRedirects - 1));
        return;
      }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.setTimeout(12_000, () => { req.destroy(new Error('httpsGet timeout')); });
  });
}

// ─── Article scraping pipeline ────────────────────────────────────────────────
const LIST_TTL_MS        = 30 * 60 * 1000;
const SCRAPE_CONCURRENCY = 3;

async function withConcurrency(fns, limit) {
  const results = new Array(fns.length);
  let next = 0;
  async function worker() {
    while (next < fns.length) {
      const i = next++;
      try { results[i] = await fns[i](); }
      catch (e) { results[i] = { _error: e.message }; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, fns.length) }, worker));
  return results;
}

const listFetchedAt = {};
const scrapePromises = new Map(); // symbol → in-flight Promise (dedup guard)

async function doScrape(symbol) {
  const listStale = (Date.now() - (listFetchedAt[symbol] ?? 0)) > LIST_TTL_MS;
  let finnhubArticles = [];

  if (listStale) {
    const to   = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const nhUrl = new URL('https://finnhub.io/api/v1/company-news');
    nhUrl.searchParams.set('symbol', symbol);
    nhUrl.searchParams.set('from', from);
    nhUrl.searchParams.set('to', to);
    nhUrl.searchParams.set('token', FINNHUB_API_KEY);
    try {
      const r = await fetch(nhUrl.toString(), { signal: AbortSignal.timeout(8_000) });
      const data = await r.json();
      if (Array.isArray(data)) { finnhubArticles = data; listFetchedAt[symbol] = Date.now(); }
    } catch (e) {
      console.warn(`[scrape] ${symbol}: Finnhub fetch failed:`, e.message);
    }
  }

  if (finnhubArticles.length === 0) return;

  const existingIds = getExistingIds(symbol);

  const resolved = await withConcurrency(finnhubArticles.map(article => async () => {
    try {
      const redirectRes = await fetch(article.url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
        headers: {
          'User-Agent': SCRAPE_UA,
          'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Cache-Control': 'no-cache',
          'Upgrade-Insecure-Requests': '1',
        },
      });
      const body = await redirectRes.text();
      const m = body.match(/"([^"]+)"/);
      return m ? { article, resolvedUrl: m[1] } : null;
    } catch {
      return null;
    }
  }), SCRAPE_CONCURRENCY);

  const toFullScrape = resolved
    .filter(Boolean)
    .filter(({ resolvedUrl }) => !existingIds.has(articleId(resolvedUrl)))
    .filter(({ resolvedUrl }) => !resolvedUrl.includes('seekingalpha.com'));

  console.log(`[scrape] ${symbol}: ${finnhubArticles.length} total, ${toFullScrape.length} new`);
  if (toFullScrape.length === 0) return;

  await withConcurrency(toFullScrape.map(({ article, resolvedUrl }) => async () => {
    const id = articleId(resolvedUrl);
    try {
      let text = null;
      let method = null;
      let title = article.headline;
      const html = await httpsGet(resolvedUrl, { 'User-Agent': 'Mozilla/5.0' });
      const dom = new JSDOM(html, { url: resolvedUrl });
      const { document } = dom.window;
      title = document.querySelector('title')?.textContent?.trim() || article.headline;
      const paragraphs = [...document.querySelectorAll('article p')];
      text = paragraphs.map(p => p.textContent?.trim()).filter(Boolean).join('\n\n');
      method = 'article-p';

      if (text.length < 300) {
        const nextScript = document.querySelector('script#__NEXT_DATA__');
        if (nextScript?.textContent) {
          try {
            const bodyMatch = JSON.stringify(JSON.parse(nextScript.textContent))
              .match(/"body"\s*:\s*"((?:[^"\\]|\\.)*)"/);
            if (bodyMatch) {
              const candidate = bodyMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
              if (candidate.length > text.length) { text = candidate; method = 'next-data'; }
            }
          } catch { /* ignore */ }
        }
        if (method === 'article-p') {
          const parsed = new Readability(dom.window.document).parse();
          const readText = parsed?.textContent?.trim() ?? '';
          if (readText.length > text.length) { text = readText; method = 'readability'; }
        }
      }

      upsertArticle({
        id, symbol,
        headline:          article.headline ?? '',
        publisher:         article.source ?? '',
        published_at:      article.datetime * 1000,
        summary:           article.summary ?? null,
        thumbnail:         article.image ?? null,
        finnhub_link:      article.url,
        full_article_link: resolvedUrl,
        title,
        full_text:         text || null,
        scrape_method:     method,
        scrape_error:      null,
        scraped_at:        Date.now(),
      });
    } catch (e) {
      console.warn(`[scrape] failed for ${id}:`, e.message);
      upsertArticle({
        id, symbol,
        headline:          article.headline ?? '',
        publisher:         article.source ?? '',
        published_at:      article.datetime * 1000,
        summary:           article.summary ?? null,
        thumbnail:         article.image ?? null,
        finnhub_link:      article.url,
        full_article_link: resolvedUrl,
        title:             article.headline,
        full_text:         null,
        scrape_method:     null,
        scrape_error:      e.message,
        scraped_at:        Date.now(),
      });
    }
  }), SCRAPE_CONCURRENCY);
}

// Returns a shared Promise for any in-flight scrape of the same symbol
function triggerScrape(symbol) {
  const sym = symbol.toUpperCase();
  if (scrapePromises.has(sym)) return scrapePromises.get(sym);
  const p = doScrape(sym).finally(() => scrapePromises.delete(sym));
  scrapePromises.set(sym, p);
  return p;
}

// GET /api/articles/:symbol — all articles with full scraped text, SQLite-backed
app.get('/api/articles/:symbol', async (req, res) => {
  const symbol = req.params.symbol.toUpperCase();
  if (!FINNHUB_API_KEY) return res.status(503).json({ error: 'FINNHUB_API_KEY not configured' });
  try {
    await triggerScrape(symbol);
  } catch (e) {
    const existing = getArticlesBySymbol(symbol);
    if (existing.length === 0) return res.status(500).json({ error: `Scrape failed: ${e.message}` });
    console.warn('[articles] scrape failed, serving DB cache:', e.message);
    return res.json({ symbol, count: existing.length, articles: existing.map(toResponse) });
  }
  const articles = getArticlesBySymbol(symbol);
  if (articles.length === 0) return res.status(404).json({ error: 'No articles found' });
  res.json({ symbol, count: articles.length, articles: articles.map(toResponse) });
});

// GET /api/article/:id — single article by universal ID
app.get('/api/article/:id', (req, res) => {
  const article = getArticleById(req.params.id);
  if (!article) return res.status(404).json({ error: 'Article not found' });
  res.json(toResponse(article));
});

// Map DB snake_case row → camelCase API response
function toResponse(row) {
  return {
    id:              row.id,
    symbol:          row.symbol,
    headline:        row.headline,
    publisher:       publisherFromUrl(row.full_article_link) ?? row.publisher,
    publishedAt:     row.published_at,
    summary:         row.summary,
    thumbnail:       row.thumbnail,
    finnhubLink:     row.finnhub_link,
    fullArticleLink: row.full_article_link,
    title:           row.title,
    fullText:        row.full_text,
    scrapeMethod:    row.scrape_method,
    scrapeError:     row.scrape_error ?? undefined,
    scrapedAt:       row.scraped_at,
  };
}

const PORT = 3001;
app.listen(PORT, () => {
  console.log(`API server → http://localhost:${PORT}`);
  // Kick off background scrapes for all real-ticker symbols, staggered to avoid hammering Finnhub
  SCRAPEABLE_SYMBOLS.forEach((sym, i) => {
    setTimeout(
      () => triggerScrape(sym).catch(e => console.warn('[startup] scrape failed:', sym, e.message)),
      i * 5_000
    );
  });
});
