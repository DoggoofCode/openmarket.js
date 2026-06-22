import { useState } from 'react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { PortfolioChart } from './PortfolioChart';
import { InstrumentTable } from './InstrumentTable';
import {
  ACCOUNTS, HOLDINGS,
  TOTAL_PORTFOLIO_VALUE, TOTAL_DAY_CHANGE_PCT,
} from '../data/mock';
import type { TimeRange } from '../types/portfolio';

export function Dashboard() {
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRange>('All');

  const filteredHoldings = selectedAccountId
    ? HOLDINGS.filter((h) => h.accountId === selectedAccountId)
    : HOLDINGS;

  const displayValue = selectedAccountId
    ? filteredHoldings.reduce((s, h) => s + h.marketValue, 0)
    : TOTAL_PORTFOLIO_VALUE;

  const displayLabel = selectedAccountId
    ? (ACCOUNTS.find((a) => a.id === selectedAccountId)?.name ?? 'Account')
    : 'Portfolio';

  return (
    <div className="app">
      <Sidebar
        accounts={ACCOUNTS}
        holdings={HOLDINGS}
        selectedAccountId={selectedAccountId}
        onSelectAccount={setSelectedAccountId}
        totalValue={TOTAL_PORTFOLIO_VALUE}
      />
      <main className="main">
        <TopBar
          label={displayLabel}
          totalValue={displayValue}
          dayChangePct={TOTAL_DAY_CHANGE_PCT}
        />
        <div className="content">
          <PortfolioChart
            timeRange={timeRange}
            onRangeChange={setTimeRange}
            selectedAccountId={selectedAccountId}
          />
          <InstrumentTable
            holdings={filteredHoldings}
            accounts={ACCOUNTS}
            groupByAccount={!selectedAccountId}
          />
        </div>
      </main>
    </div>
  );
}
