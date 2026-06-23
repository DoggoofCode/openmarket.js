import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';
import WebSocket from 'ws';
import protobuf from 'protobufjs';
import fetch from 'node-fetch';
import { CookieJar } from 'tough-cookie';
import YahooFinance from 'yahoo-finance2';

const require = createRequire(import.meta.url);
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
    const res = await fetch('https://finance.yahoo.com', {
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

// ─── News API (newsapi.org) ───────────────────────────────────────────────────
const NEWS_API_KEY = process.env.NEWS_API_KEY ?? '';
const newsCache = new Map(); // symbol → { ts, articles }
const NEWS_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

app.get('/api/news/:symbol', async (req, res) => {
  const { symbol } = req.params;

  if (!NEWS_API_KEY) {
    return res.status(503).json({ error: 'NEWS_API_KEY not configured' });
  }

  const cached = newsCache.get(symbol);
  if (cached && Date.now() - cached.ts < NEWS_CACHE_TTL) {
    return res.json(cached.articles);
  }

  try {
    const url = new URL('https://newsapi.org/v2/everything');
    url.searchParams.set('q', symbol);
    url.searchParams.set('sortBy', 'publishedAt');
    url.searchParams.set('pageSize', '30');
    url.searchParams.set('apiKey', NEWS_API_KEY);

    const r = await fetch(url.toString());
    const data = await r.json();

    if (data.status !== 'ok') {
      throw new Error(data.message ?? 'newsapi error');
    }

    // Priority: Yahoo sources first → other English → non-English
    const isYahoo = (item) => item.source?.name?.toLowerCase().includes('yahoo');
    const isEnglish = (item) => {
      const text = (item.title ?? '') + (item.description ?? '');
      const nonAscii = (text.match(/[^\x00-\x7F]/g) ?? []).length;
      return nonAscii / Math.max(text.length, 1) < 0.1;
    };
    const priority = (item) => isEnglish(item) ? 0 : isYahoo(item) ? 1 : 2;

    const articles = (data.articles ?? [])
      .sort((a, b) => priority(a) - priority(b))
      .slice(0, 8)
      .map((item, i) => ({
        id: `${symbol}-${i}-${Date.now()}`,
        title: item.title ?? '',
        publisher: item.source?.name ?? '',
        publishedAt: item.publishedAt ? new Date(item.publishedAt).getTime() : Date.now(),
        link: item.url ?? '',
        summary: item.description ?? undefined,
        thumbnail: item.urlToImage ?? null,
      }));

    newsCache.set(symbol, { ts: Date.now(), articles });
    res.json(articles);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const PORT = 3001;
app.listen(PORT, () => console.log(`API server → http://localhost:${PORT}`));
