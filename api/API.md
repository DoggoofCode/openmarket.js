# API Endpoints

Base URL: `http://localhost:3001` (dev) · proxied via Vite at `/api`

---

## Live Prices

### `GET /api/live`

Server-Sent Events stream of real-time price ticks from Yahoo Finance WebSocket.

**Response:** `text/event-stream`

On connect, replays the last known tick for each subscribed symbol, then pushes new ticks as they arrive. Keepalive `: ping` comment sent every 20s.

**Tick payload:**
```json
{
  "id": "AAPL",
  "price": 213.45,
  "change": 1.23,
  "changePercent": 0.58,
  "dayHigh": 214.10,
  "dayLow": 211.80,
  "dayVolume": 52341200,
  "marketSession": 1,
  "time": 1719350400000
}
```

**Subscribed symbols:** `AAPL`, `TSLA`, `NVDA`, `VOO`, `URTH`, `SNX`

---

### `GET /api/stream-status`

Debug endpoint showing the current state of the Yahoo WebSocket connection.

**Response:**
```json
{
  "yahooWs": "OPEN",
  "isConnecting": false,
  "reconnectPending": false,
  "sseClients": 1,
  "symbols": ["AAPL", "TSLA", "NVDA", "VOO", "URTH", "SNX"],
  "cachedTicks": {
    "AAPL": 213.45,
    "TSLA": 172.30
  }
}
```

---

## Market Data

### `GET /api/history/:symbol`

Daily OHLC history for a symbol via `yahoo-finance2`.

**Path params:**
| Param | Description |
|-------|-------------|
| `symbol` | Ticker symbol, e.g. `AAPL` |

**Query params:**
| Param | Default | Description |
|-------|---------|-------------|
| `period1` | `2020-01-01` | Start date (`YYYY-MM-DD`) |

**Response:**
```json
{
  "symbol": "AAPL",
  "quotes": [
    { "date": "2024-01-02", "close": 185.20 },
    { "date": "2024-01-03", "close": 184.25 }
  ]
}
```

---

### `GET /api/quote/:symbol`

Current quote snapshot for a symbol via `yahoo-finance2`.

**Path params:**
| Param | Description |
|-------|-------------|
| `symbol` | Ticker symbol, e.g. `TSLA` |

**Response:** Raw `yahoo-finance2` quote object (price, market cap, PE, 52w range, etc.)

---

## News

### `GET /api/news/:symbol`

Recent company news articles via [Finnhub](https://finnhub.io). Requires `FINNHUB_API_KEY` in `.env`. Results cached for 5 minutes.

**Path params:**
| Param | Description |
|-------|-------------|
| `symbol` | Ticker symbol, e.g. `NVDA` |

**Response:**
```json
[
  {
    "id": "7234567",
    "title": "NVIDIA Announces New GPU Architecture",
    "publisher": "Reuters",
    "publishedAt": 1719350400000,
    "link": "https://...",
    "summary": "...",
    "thumbnail": "https://...",
    "dataSource": "finnhub"
  }
]
```

Returns up to 40 articles from the last 30 days.

**Error (503):** `FINNHUB_API_KEY` not set in environment.

---

## Article Full-Text (Experimental)

### `GET /api/articles/:symbol`

Fetches the most recent article for a symbol from Finnhub and returns its full scraped text. Uses `@mozilla/readability` + `jsdom` for a fast plain-HTTP scrape; falls back to headless Playwright for JS-rendered pages.

**Response:**
```json
{
  "symbol": "AAPL",
  "finnhubLink": "https://...",
  "fullArticleLink": "https://...",
  "title": "Apple Reports Record Earnings",
  "publisher": "Reuters",
  "publishedAt": 1719350400000,
  "summary": "...",
  "thumbnail": "https://...",
  "fullText": "Full article body text...",
  "scrapeMethod": "readability"
}
```

| Field | Description |
|-------|-------------|
| `finnhubLink` | Original URL as returned by Finnhub |
| `fullArticleLink` | URL the scraper ultimately fetched (same for now) |
| `fullText` | Plain text extracted by Readability |
| `scrapeMethod` | `"readability"` (fast) or `"playwright"` (fallback) |

**Error (503):** `FINNHUB_API_KEY` not set in environment.  
**Error (404):** No articles found in the last 7 days.
