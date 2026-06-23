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
const SYMBOLS = ['AAPL', 'TSLA', 'NVDA', 'VOO', 'URTH'];
const SSE_CLIENTS = new Set();        // active browser EventSource connections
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
  });

  ws.on('message', (data) => {
    try {
      // Yahoo sends base64-encoded protobuf frames
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
      let decoded;
      try {
        // Try raw binary first
        decoded = PricingData.decode(buf);
      } catch {
        // Fall back to base64
        decoded = PricingData.decode(Buffer.from(buf.toString(), 'base64'));
      }

      const msg = PricingData.toObject(decoded, { defaults: false });
      if (!msg.id || !msg.price) return; // heartbeat or incomplete frame

      broadcastTick({
        id: msg.id,
        price: msg.price,
        change: msg.change ?? 0,
        changePercent: msg.changePercent ?? 0, // percentage points; 0 outside market hours
        dayHigh: msg.dayHigh ?? null,
        dayLow: msg.dayLow ?? null,
        dayVolume: msg.dayVolume ?? null,
        marketSession: msg.marketSession ?? null, // 0=regular 1=pre 4=post
        time: Date.now(),
      });
    } catch (e) {
      // Silently skip undecodable frames (heartbeats, etc.)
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

  // Send a comment ping immediately so the browser knows it's alive
  res.write(': connected\n\n');

  SSE_CLIENTS.add(res);
  console.log(`[stream] SSE client connected (${SSE_CLIENTS.size} total)`);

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

const PORT = 3001;
app.listen(PORT, () => console.log(`API server → http://localhost:${PORT}`));
