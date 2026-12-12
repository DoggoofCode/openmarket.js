#!/usr/bin/env node
// Usage: node api/test-sa.mjs <seekingalpha-url>
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { execSync } from 'child_process';
import { JSDOM } from '/Users/vedjaggi/code/openmarket.js/node_modules/jsdom/lib/api.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
chromium.use(StealthPlugin());

const HELIUM_EXE  = '/Applications/Helium.app/Contents/MacOS/Helium';
const HELIUM_DATA = path.join(os.homedir(), 'Library/Application Support/net.imput.helium');
const FOOTER = ["Analyst's Disclosure:", "Seeking Alpha's Disclosure:"];

const url = process.argv[2];
if (!url) { console.error('Usage: node api/test-sa.mjs <seekingalpha-url>'); process.exit(1); }

// Copy essential Helium profile files to a temp dir (avoids lock conflicts with a running instance)
const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'helium-sa-'));
const tmpDefault = path.join(tmpProfile, 'Default');
fs.mkdirSync(tmpDefault, { recursive: true });
console.log('Copying Helium profile...');
// rsync: skip sockets/locks, copy only what Chromium needs to authenticate
execSync(
  `rsync -a --ignore-errors --exclude="SingletonLock" --exclude="SingletonSocket" --exclude="SingletonCookie" ` +
  `"${HELIUM_DATA}/Local State" "${tmpProfile}/" 2>/dev/null; ` +
  `rsync -a --ignore-errors --exclude="*.lock" --exclude="LOCK" ` +
  `"${HELIUM_DATA}/Default/Cookies" ` +
  `"${HELIUM_DATA}/Default/Extensions" ` +
  `"${HELIUM_DATA}/Default/Local Extension Settings" ` +
  `"${tmpDefault}/" 2>/dev/null; true`,
  { shell: '/bin/bash', stdio: 'ignore' }
);

console.log(`Scraping: ${url}`);
const t0 = Date.now();

const ctx = await chromium.launchPersistentContext(tmpProfile, {
  executablePath: HELIUM_EXE,
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-blink-features=AutomationControlled',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
  ],
});

// Capture the SA article API response which returns full content when authenticated
let articleApiJson = null;
ctx.on('response', async resp => {
  const u = resp.url();
  if (/\/api\/v3\/articles\/\d+\b/.test(u) && !u.includes('/author') && !u.includes('/comment')) {
    try { articleApiJson = await resp.json(); } catch {}
  }
});

const page = await ctx.newPage();
await page.goto(url, { waitUntil: 'commit', timeout: 30_000 });
await page.waitForTimeout(6000);

let text = null;
let method = null;
const attrs = articleApiJson?.data?.attributes ?? {};

// Primary: authenticated API response (full HTML content)
if (attrs.content && attrs.content.length > 3000) {
  const dom = new JSDOM(attrs.content);
  const ps = [...dom.window.document.querySelectorAll('p, h2, h3, li')]
    .map(el => el.textContent?.trim())
    .filter(t => t && t.length > 20 && !FOOTER.some(f => t.startsWith(f)));
  text = ps.join('\n\n');
  method = 'sa-api-content';
}

// Fallback: DOM paragraphs (logged-in users see full content in p.paywall-full-content)
if (!text || text.length < 500) {
  const dom = await page.evaluate((footers) => {
    const sel = 'p.paywall-full-content, [class*="paywall"] p, article p';
    const ps = [...document.querySelectorAll(sel)]
      .map(p => p.textContent?.trim())
      .filter(t => t && t.length > 20 && !footers.some(f => t.startsWith(f)));
    return { ps, title: document.title };
  }, FOOTER);
  if (dom.ps.length > 0) { text = dom.ps.join('\n\n'); method = 'sa-dom'; }
}

await ctx.close();
fs.rmSync(tmpProfile, { recursive: true, force: true });

console.log('\n─────────────────────────────────────');
console.log(`Title:      ${attrs.title ?? 'unknown'}`);
console.log(`Paywalled:  isLockedPro=${attrs.isLockedPro ?? '?'} isPaywalled=${attrs.isPaywalled ?? '?'}`);
console.log(`Method:     ${method ?? 'none'}`);
console.log(`API chars:  ${attrs.content?.length ?? 0}`);
console.log(`Extracted:  ${text?.length ?? 0} chars  (${Date.now() - t0}ms)`);
console.log('─────────────────────────────────────\n');
console.log(text ?? '(no content — make sure you are logged in to SA in Helium)');
