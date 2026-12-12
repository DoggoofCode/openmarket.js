import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH ?? path.join(__dirname, 'articles.db');

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS articles (
    id               TEXT PRIMARY KEY,
    symbol           TEXT NOT NULL,
    headline         TEXT,
    publisher        TEXT,
    published_at     INTEGER,
    summary          TEXT,
    thumbnail        TEXT,
    finnhub_link     TEXT,
    full_article_link TEXT,
    title            TEXT,
    full_text        TEXT,
    scrape_method    TEXT,
    scrape_error     TEXT,
    scraped_at       INTEGER,
    created_at       INTEGER DEFAULT (unixepoch() * 1000)
  );

  CREATE INDEX IF NOT EXISTS idx_articles_symbol_date
    ON articles (symbol, published_at DESC);

  CREATE INDEX IF NOT EXISTS idx_articles_full_article_link
    ON articles (full_article_link);
`);

// Deterministic ID: SHA-256 of the resolved article URL
export function articleId(fullArticleLink) {
  return createHash('sha256').update(fullArticleLink).digest('hex').slice(0, 32);
}

const upsert = db.prepare(`
  INSERT INTO articles
    (id, symbol, headline, publisher, published_at, summary, thumbnail,
     finnhub_link, full_article_link, title, full_text, scrape_method, scrape_error, scraped_at)
  VALUES
    (@id, @symbol, @headline, @publisher, @published_at, @summary, @thumbnail,
     @finnhub_link, @full_article_link, @title, @full_text, @scrape_method, @scrape_error, @scraped_at)
  ON CONFLICT(id) DO UPDATE SET
    full_text      = excluded.full_text,
    scrape_method  = excluded.scrape_method,
    scrape_error   = excluded.scrape_error,
    scraped_at     = excluded.scraped_at
`);

export function upsertArticle(row) {
  upsert.run(row);
}

const selectBySymbol = db.prepare(`
  SELECT * FROM articles
  WHERE symbol = ?
  ORDER BY published_at DESC
`);

export function getArticlesBySymbol(symbol) {
  return selectBySymbol.all(symbol.toUpperCase());
}

const selectById = db.prepare(`
  SELECT * FROM articles WHERE id = ?
`);

export function getArticleById(id) {
  return selectById.get(id) ?? null;
}

const countBySymbol = db.prepare(`
  SELECT COUNT(*) as n FROM articles WHERE symbol = ?
`);

export function countArticles(symbol) {
  return countBySymbol.get(symbol.toUpperCase()).n;
}

// IDs already in DB for a given symbol (to skip re-scraping)
const existingIds = db.prepare(`
  SELECT id FROM articles WHERE symbol = ?
`);

export function getExistingIds(symbol) {
  return new Set(existingIds.all(symbol.toUpperCase()).map(r => r.id));
}

// Returns a Map of finnhub_link → { id, fullArticleLink } for the news endpoint
const finnhubLinkRows = db.prepare(`
  SELECT id, finnhub_link, full_article_link FROM articles WHERE symbol = ?
`);

export function getFinnhubLinkMap(symbol) {
  const rows = finnhubLinkRows.all(symbol.toUpperCase());
  return new Map(rows.map(r => [r.finnhub_link, { id: r.id, fullArticleLink: r.full_article_link }]));
}

export default db;
