import { useState, useMemo, useEffect } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { PortfolioChart } from './PortfolioChart';
import { InstrumentTable } from './InstrumentTable';
import { HistoryView } from './HistoryView';
import { HistoryPage } from './HistoryPage';
import { InstrumentDetail } from './InstrumentDetail';
import { InstrumentPicker } from './InstrumentPicker';
import { Settings } from './Settings';
import { PortfoliosSection } from './PortfoliosSection';
import { PortfolioManagerModal } from './PortfolioManagerModal';
import {
  ACCOUNTS, HOLDINGS, INSTRUMENTS,
  TOTAL_DAY_CHANGE_PCT,
} from '../data/mock';
import userData from '../data/userData.json';
import { useLivePrices } from '../hooks/useLivePrices';
import type { PriceSourceInfo } from '../hooks/useLivePrices';
import { useLiveStream } from '../hooks/useLiveStream';
import type { HoldingRow, Portfolio, TimeRange, AppView } from '../types/portfolio';

const PF_LS_KEY = 'pf-portfolios-v2';

function loadPortfolios(): Portfolio[] {
  try {
    const v = localStorage.getItem(PF_LS_KEY);
    if (v) return JSON.parse(v) as Portfolio[];
  } catch { /* ignore */ }
  return userData.defaultPortfolios as Portfolio[];
}

function savePortfolios(pfs: Portfolio[]) {
  try { localStorage.setItem(PF_LS_KEY, JSON.stringify(pfs)); } catch { /* ignore */ }
}

interface Props {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

function applyLivePrices(
  holdings: HoldingRow[],
  prices: Record<string, { price: number; dayChangePct: number }>,
): HoldingRow[] {
  return holdings.map((h) => {
    const live = prices[h.instrumentId];
    if (!live) return h;
    const { price: currentPrice, dayChangePct } = live;
    return {
      ...h,
      currentPrice,
      dayChangePct: Math.round(dayChangePct * 100) / 100,
      marketValue: Math.round(h.quantity * currentPrice * 100) / 100,
      totalReturnPct: h.avgCostBasis > 0
        ? Math.round(((currentPrice - h.avgCostBasis) / h.avgCostBasis) * 10000) / 100
        : 0,
    };
  });
}

// NYSE regular session: Mon–Fri, 09:30–16:00 America/New_York
function isRegularMarketHours(): boolean {
  const etNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const day = etNow.getDay();
  if (day === 0 || day === 6) return false;
  const mins = etNow.getHours() * 60 + etNow.getMinutes();
  return mins >= 9 * 60 + 30 && mins < 16 * 60;
}

export function Dashboard({ theme, onToggleTheme }: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const { symbol } = useParams<{ symbol?: string }>();

  const view: AppView = location.pathname.startsWith('/instruments')
    ? 'instruments'
    : location.pathname.startsWith('/history')
      ? 'history'
      : location.pathname.startsWith('/settings')
        ? 'settings'
        : 'overview';

  // URL param is the symbol (e.g. "AAPL"); map back to instrument ID. Null when no symbol — shows picker.
  const selectedInstrumentId = useMemo((): string | null => {
    if (!symbol) return null;
    return (
      Object.keys(INSTRUMENTS).find(
        (id) => INSTRUMENTS[id].symbol === symbol || id === symbol
      ) ?? null
    );
  }, [symbol]);

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRange>('All');
  const [isLive, setIsLive] = useState(() => isRegularMarketHours());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pfManagerOpen, setPfManagerOpen] = useState(false);
  const [portfolios, setPortfolios] = useState<Portfolio[]>(loadPortfolios);

  function handlePortfoliosChange(pfs: Portfolio[]) {
    setPortfolios(pfs);
    savePortfolios(pfs);
  }

  useEffect(() => {
    if (!historyOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setHistoryOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [historyOpen]);

  const { prices: pollPrices, lastSync, syncing, marketState, apiDown, refresh } = useLivePrices();
  const { prices: streamPrices, connected: streamConnected } = useLiveStream(isLive);

  // Poll prices are the warm baseline. Stream overrides price per-symbol as ticks arrive,
  // but we keep the poll's dayChangePct when the stream sends 0 (common outside market hours).
  const livePrices = useMemo(() => {
    if (!isLive) return pollPrices;
    const merged = { ...pollPrices };
    for (const [id, tick] of Object.entries(streamPrices)) {
      merged[id] = {
        price: tick.price,
        dayChangePct: tick.dayChangePct !== 0 ? tick.dayChangePct : (pollPrices[id]?.dayChangePct ?? 0),
      };
    }
    return merged;
  }, [isLive, pollPrices, streamPrices]);

  const priceSource: PriceSourceInfo = {
    isLive,
    streamSymbols: new Set(Object.keys(streamPrices)),
    marketState: marketState ?? null,
  };

  const liveHoldings = useMemo(
    () => applyLivePrices(HOLDINGS, livePrices),
    [livePrices],
  );

  const totalLiveValue = useMemo(
    () => Math.round(liveHoldings.reduce((s, h) => s + h.marketValue, 0) * 100) / 100,
    [liveHoldings],
  );

  // Weighted portfolio day change from live equity prices; falls back to mock when no live data
  const liveDayChangePct = useMemo(() => {
    if (Object.keys(livePrices).length === 0) return TOTAL_DAY_CHANGE_PCT;
    if (totalLiveValue === 0) return TOTAL_DAY_CHANGE_PCT;
    const weighted = liveHoldings
      .filter((h) => h.instrumentId in livePrices)
      .reduce((s, h) => s + h.dayChangePct * (h.marketValue / totalLiveValue), 0);
    return Math.round(weighted * 100) / 100;
  }, [livePrices, liveHoldings, totalLiveValue]);

  const filteredHoldings = selectedAccountId
    ? liveHoldings.filter((h) => h.accountId === selectedAccountId)
    : liveHoldings;

  // Instrument view: aggregate across all accounts holding this instrument
  const instrumentHoldings = selectedInstrumentId
    ? liveHoldings.filter((h) => h.instrumentId === selectedInstrumentId)
    : [];
  const instrumentValue = Math.round(instrumentHoldings.reduce((s, h) => s + h.marketValue, 0) * 100) / 100;
  const instrumentCost = instrumentHoldings.reduce((s, h) => s + h.quantity * h.avgCostBasis, 0);
  const instrumentReturnPct = instrumentCost > 0
    ? Math.round(((instrumentValue - instrumentCost) / instrumentCost) * 10000) / 100
    : 0;

  const displayValue = view === 'instruments' && selectedInstrumentId
    ? instrumentValue
    : selectedAccountId
      ? filteredHoldings.reduce((s, h) => s + h.marketValue, 0)
      : totalLiveValue;

  const displayChangePct = (view === 'instruments' && selectedInstrumentId)
    ? instrumentReturnPct
    : liveDayChangePct;

  const displayLabel =
    view === 'settings' ? 'Settings'
    : view === 'history' ? 'History'
    : view === 'instruments' && selectedInstrumentId
      ? (INSTRUMENTS[selectedInstrumentId]?.symbol ?? 'Instrument')
    : view === 'instruments' ? 'Instruments'
    : selectedAccountId
      ? (ACCOUNTS.find((a) => a.id === selectedAccountId)?.name ?? 'Account')
      : 'Portfolio';

  function handleSelectView(v: AppView) {
    if (v !== 'overview') setSelectedAccountId(null);
    setSidebarOpen(false);
    if (v === 'overview') navigate('/');
    else if (v === 'history') navigate('/history');
    else if (v === 'settings') navigate('/settings');
    else navigate('/instruments');
  }

  function handleSelectInstrument(id: string) {
    const instr = INSTRUMENTS[id];
    navigate(`/instruments/${encodeURIComponent(instr?.symbol ?? id)}`);
    setSidebarOpen(false);
  }

  return (
    <div className="app">
      <Sidebar
        accounts={ACCOUNTS}
        holdings={liveHoldings}
        selectedAccountId={selectedAccountId}
        onSelectAccount={setSelectedAccountId}
        totalValue={totalLiveValue}
        view={view}
        onSelectView={handleSelectView}
        onOpenHistory={() => setHistoryOpen(true)}
        selectedInstrumentId={selectedInstrumentId}
        onSelectInstrument={handleSelectInstrument}
        lastSync={lastSync}
        syncing={syncing}
        isLive={isLive}
        onToggleLive={() => setIsLive((v) => !v)}
        onRefresh={refresh}
        streamConnected={streamConnected}
        marketState={marketState}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
      <main className="main">
        <TopBar
          label={displayLabel}
          totalValue={view === 'settings' ? null : displayValue}
          dayChangePct={view === 'settings' ? null : displayChangePct}
          onMenuOpen={() => setSidebarOpen(true)}
        />
        {apiDown && (
          <div className="api-down-banner" role="alert">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 1.5L14.5 13H1.5L8 1.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
              <path d="M8 6v3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              <circle cx="8" cy="11.5" r="0.75" fill="currentColor"/>
            </svg>
            <span>Live prices unavailable — prices shown are simulated and do not reflect real market data.</span>
            <button className="api-down-banner__retry" onClick={refresh}>
              Retry now
            </button>
          </div>
        )}
        <div className="content">
          {view === 'overview' && (
            <>
              <PortfolioChart
                timeRange={timeRange}
                onRangeChange={setTimeRange}
                selectedAccountId={selectedAccountId}
              />
              <PortfoliosSection
                portfolios={portfolios}
                holdings={liveHoldings}
                onOpenManager={() => setPfManagerOpen(true)}
              />
              <InstrumentTable
                holdings={filteredHoldings}
                accounts={ACCOUNTS}
                groupByAccount={!selectedAccountId}
                priceSource={priceSource}
                onNavigateToInstrument={handleSelectInstrument}
              />
            </>
          )}
          {view === 'history' && (
            <HistoryPage currentPrices={
              Object.fromEntries(Object.entries(livePrices).map(([id, v]) => [id, v.price]))
            } />
          )}
          {view === 'instruments' && selectedInstrumentId && (
            <InstrumentDetail instrumentId={selectedInstrumentId} />
          )}
          {view === 'instruments' && !selectedInstrumentId && (
            <InstrumentPicker holdings={liveHoldings} onSelect={handleSelectInstrument} />
          )}
          {view === 'settings' && (
            <Settings theme={theme} onToggleTheme={onToggleTheme} />
          )}
        </div>

        {/* Portfolio manager modal */}
        <PortfolioManagerModal
          open={pfManagerOpen}
          onClose={() => setPfManagerOpen(false)}
          portfolios={portfolios}
          onChange={handlePortfoliosChange}
          holdings={liveHoldings}
        />

        {/* History modal — floats above any view */}
        {historyOpen && (
          <div className="history-modal" role="dialog" aria-modal="true" aria-label="Trade History">
            <div className="history-modal__backdrop" onClick={() => setHistoryOpen(false)} />
            <div className="history-modal__panel">
              <header className="history-modal__header">
                <span className="history-modal__title">Trade History</span>
                <button
                  className="history-modal__close"
                  onClick={() => setHistoryOpen(false)}
                  aria-label="Close history"
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <path d="M2 2L12 12M12 2L2 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </button>
              </header>
              <div className="history-modal__body">
                <HistoryView />
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
