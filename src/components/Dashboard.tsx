import { useState } from 'react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { PortfolioChart } from './PortfolioChart';
import { InstrumentTable } from './InstrumentTable';
import { HistoryView } from './HistoryView';
import { InstrumentDetail } from './InstrumentDetail';
import {
  ACCOUNTS, HOLDINGS, INSTRUMENTS,
  TOTAL_PORTFOLIO_VALUE, TOTAL_DAY_CHANGE_PCT,
} from '../data/mock';
import type { TimeRange, AppView } from '../types/portfolio';

interface Props {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

const FIRST_INSTRUMENT = Object.keys(INSTRUMENTS)[0];

export function Dashboard({ theme, onToggleTheme }: Props) {
  const [view, setView] = useState<AppView>('overview');
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [selectedInstrumentId, setSelectedInstrumentId] = useState<string>(FIRST_INSTRUMENT);
  const [timeRange, setTimeRange] = useState<TimeRange>('All');

  const filteredHoldings = selectedAccountId
    ? HOLDINGS.filter((h) => h.accountId === selectedAccountId)
    : HOLDINGS;

  const displayValue = selectedAccountId
    ? filteredHoldings.reduce((s, h) => s + h.marketValue, 0)
    : TOTAL_PORTFOLIO_VALUE;

  const displayLabel =
    view === 'history' ? 'History'
    : view === 'instruments' ? (INSTRUMENTS[selectedInstrumentId]?.symbol ?? 'Instrument')
    : selectedAccountId
      ? (ACCOUNTS.find((a) => a.id === selectedAccountId)?.name ?? 'Account')
      : 'Portfolio';

  function handleSelectView(v: AppView) {
    setView(v);
    if (v !== 'overview') setSelectedAccountId(null);
  }

  return (
    <div className="app">
      <Sidebar
        accounts={ACCOUNTS}
        holdings={HOLDINGS}
        selectedAccountId={selectedAccountId}
        onSelectAccount={setSelectedAccountId}
        totalValue={TOTAL_PORTFOLIO_VALUE}
        view={view}
        onSelectView={handleSelectView}
        selectedInstrumentId={selectedInstrumentId}
        onSelectInstrument={setSelectedInstrumentId}
      />
      <main className="main">
        <TopBar
          label={displayLabel}
          totalValue={displayValue}
          dayChangePct={TOTAL_DAY_CHANGE_PCT}
          theme={theme}
          onToggleTheme={onToggleTheme}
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
