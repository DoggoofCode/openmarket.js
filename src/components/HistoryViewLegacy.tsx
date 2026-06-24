import { useState } from 'react';
import { format } from 'date-fns';
import { TRADES, INSTRUMENTS, ACCOUNTS } from '../data/mock';

type SortField = 'date' | 'instrument' | 'type' | 'quantity' | 'price' | 'value';

const fmtUSD = (v: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(v);
const fmtEUR = (v: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 }).format(v);

export function HistoryViewLegacy({ searchQuery = '' }: { searchQuery?: string }) {
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  function handleSort(field: SortField) {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortField(field); setSortDir('desc'); }
  }

  const rows = [...TRADES].map((t) => {
    const instr = INSTRUMENTS[t.instrumentId];
    const account = ACCOUNTS.find((a) => a.id === t.accountId);
    const value = t.quantity * t.price;
    return { ...t, instr, account, value };
  });

  rows.sort((a, b) => {
    let cmp = 0;
    if (sortField === 'date') cmp = a.date.localeCompare(b.date);
    else if (sortField === 'instrument') cmp = (a.instr?.symbol ?? '').localeCompare(b.instr?.symbol ?? '');
    else if (sortField === 'type') cmp = a.type.localeCompare(b.type);
    else if (sortField === 'quantity') cmp = a.quantity - b.quantity;
    else if (sortField === 'price') cmp = a.price - b.price;
    else if (sortField === 'value') cmp = a.value - b.value;
    return sortDir === 'asc' ? cmp : -cmp;
  });

  function sortIndicator(field: SortField) {
    if (sortField !== field) return <span className="sort-indicator">↕</span>;
    return <span className="sort-indicator">{sortDir === 'asc' ? '↑' : '↓'}</span>;
  }

  return (
    <div className="history-view">
      <div className="table-section">
        <table className="holdings-table history-table" aria-label="Trade history">
          <thead>
            <tr>
              <th className={sortField === 'date' ? 'sorted' : ''} onClick={() => handleSort('date')}>
                Date {sortIndicator('date')}
              </th>
              <th className={sortField === 'instrument' ? 'sorted' : ''} onClick={() => handleSort('instrument')}>
                Instrument {sortIndicator('instrument')}
              </th>
              <th className={sortField === 'type' ? 'sorted' : ''} onClick={() => handleSort('type')}>
                Type {sortIndicator('type')}
              </th>
              <th className={`right ${sortField === 'quantity' ? 'sorted' : ''}`} onClick={() => handleSort('quantity')}>
                Qty / Face {sortIndicator('quantity')}
              </th>
              <th className={`right ${sortField === 'price' ? 'sorted' : ''}`} onClick={() => handleSort('price')}>
                Price {sortIndicator('price')}
              </th>
              <th className={`right ${sortField === 'value' ? 'sorted' : ''}`} onClick={() => handleSort('value')}>
                Total Value {sortIndicator('value')}
              </th>
              <th>Account</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isFCN = row.instr?.type === 'fixed-coupon';
              const isEUR = row.instr?.currency === 'EUR';
              const fmt = isEUR ? fmtEUR : fmtUSD;
              const faceValue = isFCN ? row.quantity * 100 : null;

              const q = searchQuery.toLowerCase();
              const rowMatches = !!searchQuery && (
                row.instr?.symbol?.toLowerCase().includes(q) ||
                row.instr?.name?.toLowerCase().includes(q)
              );
              const rowDim = !!searchQuery && !rowMatches;

              return (
                <tr key={row.id} className={rowMatches ? 'history-row--match' : rowDim ? 'history-row--dim' : ''}>
                  <td className="num history-date">
                    {format(new Date(row.date + 'T00:00:00Z'), 'd MMM yyyy')}
                  </td>
                  <td>
                    <div className="history-instrument">
                      <span className="history-symbol">{row.instr?.symbol ?? row.instrumentId}</span>
                      <span className="history-name muted">{row.instr?.name}</span>
                    </div>
                  </td>
                  <td>
                    <span className={`trade-type-badge trade-type-badge--${row.type}`}>
                      {row.type === 'buy' ? '▲ Buy' : '▼ Sell'}
                    </span>
                  </td>
                  <td className="right num">
                    {faceValue !== null
                      ? fmt(faceValue)
                      : row.quantity.toLocaleString('en-US')}
                  </td>
                  <td className="right num">
                    {isFCN
                      ? `${row.price.toFixed(2)} / 100`
                      : fmt(row.price)}
                  </td>
                  <td className={`right num ${row.type === 'buy' ? 'gain' : 'loss'}`}>
                    {fmt(row.value)}
                  </td>
                  <td className="muted history-account">
                    <span className="account-institution">{row.account?.institution}</span>
                    <span className="account-type faint">{row.account?.type}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
