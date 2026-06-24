import { useState, useRef, useEffect } from 'react';
import { HistoryViewTimeline } from './HistoryViewTimeline';
import { HistoryViewLegacy } from './HistoryViewLegacy';

type HistoryMode = 'timeline' | 'table';

export function HistoryPage({ currentPrices = {} }: { currentPrices?: Record<string, number> }) {
  const [mode, setMode] = useState<HistoryMode>('timeline');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!searchOpen) return;
    const id = setTimeout(() => inputRef.current?.focus(), 40);
    return () => clearTimeout(id);
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setSearchQuery('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen]);

  function openSearch() { setSearchOpen(true); }

  function closeSearch() {
    setSearchOpen(false);
    setSearchQuery('');
  }

  return (
    <div className={`history-page${mode === 'timeline' ? ' history-page--timeline' : ''}`}>
      <div className="history-page__header">
        <h2 className="view-title">Trade History</h2>
        <div className="history-page__controls">

          {/* Search */}
          <div className={`history-search${searchOpen ? ' history-search--open' : ''}`}>
            <button
              className="history-search__btn"
              onClick={searchOpen ? closeSearch : openSearch}
              aria-label={searchOpen ? 'Close search' : 'Search trades'}
              aria-expanded={searchOpen}
            >
              {searchOpen ? (
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M1.5 1.5L10.5 10.5M10.5 1.5L1.5 10.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                </svg>
              ) : (
                <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
                  <circle cx="5.5" cy="5.5" r="3.8" stroke="currentColor" strokeWidth="1.2"/>
                  <path d="M8.8 8.8L11 11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                </svg>
              )}
            </button>
            <div className="history-search__expand">
              <input
                ref={inputRef}
                className="history-search__input"
                type="text"
                placeholder="Ticker or name…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search transactions"
              />
            </div>
          </div>

          {/* Mode toggle */}
          <div className="history-mode-toggle" role="group" aria-label="History view mode">
            <button
              className={`history-mode-btn${mode === 'timeline' ? ' history-mode-btn--active' : ''}`}
              onClick={() => setMode('timeline')}
              aria-pressed={mode === 'timeline'}
            >
              <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
                <line x1="1" y1="6.5" x2="12" y2="6.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                <circle cx="3.5" cy="6.5" r="2" fill="currentColor" />
                <circle cx="9.5" cy="6.5" r="2" fill="currentColor" />
                <line x1="3.5" y1="6.5" x2="3.5" y2="2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                <line x1="9.5" y1="6.5" x2="9.5" y2="11" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
              </svg>
              Timeline
            </button>
            <button
              className={`history-mode-btn${mode === 'table' ? ' history-mode-btn--active' : ''}`}
              onClick={() => setMode('table')}
              aria-pressed={mode === 'table'}
            >
              <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
                <rect x="1" y="1" width="11" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
                <line x1="1" y1="4.5" x2="12" y2="4.5" stroke="currentColor" strokeWidth="1.2" />
                <line x1="1" y1="8" x2="12" y2="8" stroke="currentColor" strokeWidth="1.2" />
                <line x1="4.5" y1="4.5" x2="4.5" y2="12" stroke="currentColor" strokeWidth="1.2" />
              </svg>
              Table
            </button>
          </div>

        </div>
      </div>

      {mode === 'timeline'
        ? <HistoryViewTimeline currentPrices={currentPrices} searchQuery={searchQuery} />
        : <HistoryViewLegacy searchQuery={searchQuery} />
      }
    </div>
  );
}
