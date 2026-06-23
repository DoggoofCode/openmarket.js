import { useState, useMemo } from 'react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { PortfolioChart } from './PortfolioChart';
import { InstrumentTable } from './InstrumentTable';
import { HistoryView } from './HistoryView';
import { InstrumentDetail } from './InstrumentDetail';
import {
  ACCOUNTS, HOLDINGS, INSTRUMENTS,
  TOTAL_DAY_CHANGE_PCT,
} from '../data/mock';
import { useLivePrices } from '../hooks/useLivePrices';
import type { PriceSourceInfo } from '../hooks/useLivePrices';
import { useLiveStream } from '../hooks/useLiveStream';
import type { HoldingRow, TimeRange, AppView } from '../types/portfolio';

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

const FIRST_INSTRUMENT = Object.keys(INSTRUMENTS)[0];

// NYSE regular session: Mon–Fri, 09:30–16:00 America/New_York
function isRegularMarketHours(): boolean {
  const etNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const day = etNow.getDay(); // 0=Sun, 6=Sat
  if (day === 0 || day === 6) return false;
  const mins = etNow.getHours() * 60 + etNow.getMinutes();
  return mins >= 9 * 60 + 30 && mins < 16 * 60;
}

export function Dashboard({ theme, onToggleTheme }: Props) {
  const [view, setView] = useState<AppView>('overview');
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [selectedInstrumentId, setSelectedInstrumentId] = useState<string>(FIRST_INSTRUMENT);
  const [timeRange, setTimeRange] = useState<TimeRange>('All');
  const [isLive, setIsLive] = useState(() => isRegularMarketHours());
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { prices: pollPrices, lastSync, syncing, marketState, refresh } = useLivePrices();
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
  const instrumentHoldings = liveHoldings.filter((h) => h.instrumentId === selectedInstrumentId);
  const instrumentValue = Math.round(instrumentHoldings.reduce((s, h) => s + h.marketValue, 0) * 100) / 100;
  const instrumentCost = instrumentHoldings.reduce((s, h) => s + h.quantity * h.avgCostBasis, 0);
  const instrumentReturnPct = instrumentCost > 0
    ? Math.round(((instrumentValue - instrumentCost) / instrumentCost) * 10000) / 100
    : 0;

  const displayValue = view === 'instruments'
    ? instrumentValue
    : selectedAccountId
      ? filteredHoldings.reduce((s, h) => s + h.marketValue, 0)
      : totalLiveValue;

  const displayChangePct = view === 'instruments' ? instrumentReturnPct : liveDayChangePct;

  const displayLabel =
    view === 'history' ? 'History'
    : view === 'instruments' ? (INSTRUMENTS[selectedInstrumentId]?.symbol ?? 'Instrument')
    : selectedAccountId
      ? (ACCOUNTS.find((a) => a.id === selectedAccountId)?.name ?? 'Account')
      : 'Portfolio';

  function handleSelectView(v: AppView) {
    setView(v);
    if (v !== 'overview') setSelectedAccountId(null);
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
        selectedInstrumentId={selectedInstrumentId}
        onSelectInstrument={setSelectedInstrumentId}
        lastSync={lastSync}
        syncing={syncing}
        isLive={isLive}
        streamConnected={streamConnected}
        marketState={marketState}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
      <main className="main">
        <TopBar
          label={displayLabel}
          totalValue={displayValue}
          dayChangePct={displayChangePct}
          theme={theme}
          onToggleTheme={onToggleTheme}
          onRefresh={refresh}
          syncing={syncing}
          isLive={isLive}
          onToggleLive={() => setIsLive((v) => !v)}
          onMenuOpen={() => setSidebarOpen(true)}
        />
        <div className="content">
          {view === 'overview' && (
            <>
              <PortfolioChart
                timeRange={timeRange}
                onRangeChange={setTimeRange}
                selectedAccountId={selectedAccountId}
              />
              <InstrumentTable
                holdings={filteredHoldings}
                accounts={ACCOUNTS}
                groupByAccount={!selectedAccountId}
                priceSource={priceSource}
                onNavigateToInstrument={(id) => {
                  setSelectedInstrumentId(id);
                  setView('instruments');
                }}
              />
            </>
          )}
          {view === 'history' && <HistoryView />}
          {view === 'instruments' && <InstrumentDetail instrumentId={selectedInstrumentId} />}
        </div>
      </main>
    </div>
  );
}
