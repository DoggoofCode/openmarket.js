import { useState } from 'react';

interface Props {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

// ─── Reusable primitives ──────────────────────────────────────────────────────

function Section({ title, description, children }: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="settings-section">
      <div className="settings-section__header">
        <h2 className="settings-section__title">{title}</h2>
        {description && <p className="settings-section__desc">{description}</p>}
      </div>
      <div className="settings-section__body">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="settings-row">
      <div className="settings-row__label-wrap">
        <span className="settings-row__label">{label}</span>
        {hint && <span className="settings-row__hint">{hint}</span>}
      </div>
      <div className="settings-row__control">{children}</div>
    </div>
  );
}

function Toggle({ on, onChange, disabled }: { on: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      className={`settings-toggle${on ? ' settings-toggle--on' : ''}${disabled ? ' settings-toggle--disabled' : ''}`}
      onClick={disabled ? undefined : onChange}
      aria-disabled={disabled}
    >
      <span className="settings-toggle__thumb" />
    </button>
  );
}

function DummyBtn({ children, variant = 'default' }: { children: React.ReactNode; variant?: 'default' | 'danger' }) {
  const [clicked, setClicked] = useState(false);
  return (
    <button
      className={`settings-btn settings-btn--${variant}${clicked ? ' settings-btn--clicked' : ''}`}
      onClick={() => { setClicked(true); setTimeout(() => setClicked(false), 1200); }}
    >
      {clicked ? 'Coming soon' : children}
    </button>
  );
}

// ─── Bank Connectors ──────────────────────────────────────────────────────────

interface Connector {
  id: string;
  name: string;
  institution: string;
  status: 'connected' | 'error' | 'pending';
  lastSync: string;
  accounts: number;
}

const MOCK_CONNECTORS: Connector[] = [
  { id: '1', name: 'Chase Brokerage', institution: 'JPMorgan Chase', status: 'connected', lastSync: '2 min ago', accounts: 2 },
  { id: '2', name: 'Interactive Brokers', institution: 'IBKR', status: 'connected', lastSync: '5 min ago', accounts: 1 },
  { id: '3', name: 'Fidelity ISA', institution: 'Fidelity Investments', status: 'error', lastSync: '3 days ago', accounts: 1 },
];

const AVAILABLE_INTEGRATIONS = [
  { name: 'Plaid', desc: 'US & Canada banks' },
  { name: 'Open Banking', desc: 'UK & EU banks' },
  { name: 'Schwab', desc: 'Direct API' },
  { name: 'Robinhood', desc: 'Direct API' },
];

function ConnectorCard({ connector, onRemove }: { connector: Connector; onRemove: () => void }) {
  const statusLabel = connector.status === 'connected' ? 'Connected'
    : connector.status === 'error' ? 'Auth error'
    : 'Pending';

  return (
    <div className="connector-card">
      <div className="connector-card__icon" aria-hidden="true">
        {connector.institution.slice(0, 2).toUpperCase()}
      </div>
      <div className="connector-card__info">
        <span className="connector-card__name">{connector.name}</span>
        <span className="connector-card__meta faint">
          {connector.institution} · {connector.accounts} account{connector.accounts !== 1 ? 's' : ''}
        </span>
      </div>
      <div className="connector-card__right">
        <span className={`connector-status connector-status--${connector.status}`}>
          <span className="connector-status__dot" aria-hidden="true" />
          {statusLabel}
        </span>
        <span className="connector-card__sync faint">{connector.lastSync}</span>
      </div>
      <button className="connector-card__remove" onClick={onRemove} aria-label={`Remove ${connector.name}`} title="Remove">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M2 2L10 10M10 2L2 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

// ─── Profile section content ──────────────────────────────────────────────────

function ProfileSection() {
  const [name, setName] = useState('Demo User');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);

  return (
    <Section title="Profile">
      <div className="settings-profile">
        <div className="settings-avatar" aria-hidden="true">
          {name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
        </div>
        <div className="settings-profile__info">
          {editing ? (
            <form
              className="settings-profile__edit-row"
              onSubmit={(e) => { e.preventDefault(); setName(draft); setEditing(false); }}
            >
              <input
                className="settings-input"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                autoFocus
                aria-label="Display name"
              />
              <button type="submit" className="settings-btn settings-btn--primary">Save</button>
              <button type="button" className="settings-btn" onClick={() => { setDraft(name); setEditing(false); }}>Cancel</button>
            </form>
          ) : (
            <div className="settings-profile__edit-row">
              <span className="settings-profile__name">{name}</span>
              <button className="settings-btn" onClick={() => setEditing(true)}>Edit</button>
            </div>
          )}
          <span className="settings-profile__email faint">demo@openmarket.io</span>
        </div>
      </div>
    </Section>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function Settings({ theme, onToggleTheme }: Props) {
  // Appearance
  const [currency, setCurrency] = useState('USD');
  const [compactNumbers, setCompactNumbers] = useState(false);
  const [showPnl, setShowPnl] = useState(true);

  // Notifications
  const [priceAlerts, setPriceAlerts] = useState(true);
  const [dailySummary, setDailySummary] = useState(false);
  const [newsDigest, setNewsDigest] = useState(true);
  const [tradeConfirms, setTradeConfirms] = useState(true);

  // Security
  const [twoFactor, setTwoFactor] = useState(false);
  const [sessionAlerts, setSessionAlerts] = useState(true);

  // Connectors
  const [connectors, setConnectors] = useState(MOCK_CONNECTORS);
  const [addOpen, setAddOpen] = useState(false);

  return (
    <div className="settings-page">

      <ProfileSection />

      {/* ── Appearance ── */}
      <Section title="Appearance" description="Customize how openmarket looks and displays data.">
        <Row label="Theme" hint="Applied immediately">
          <div className="settings-theme-toggle">
            <button
              className={`settings-theme-btn${theme === 'light' ? ' settings-theme-btn--active' : ''}`}
              onClick={() => theme === 'dark' && onToggleTheme()}
              aria-pressed={theme === 'light'}
            >
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <circle cx="7" cy="7" r="2.8" stroke="currentColor" strokeWidth="1.4" />
                <path d="M7 1v1.2M7 11.8V13M1 7h1.2M11.8 7H13M2.93 2.93l.85.85M10.22 10.22l.85.85M10.22 3.78l.85-.85M2.93 11.07l.85-.85"
                  stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
              Light
            </button>
            <button
              className={`settings-theme-btn${theme === 'dark' ? ' settings-theme-btn--active' : ''}`}
              onClick={() => theme === 'light' && onToggleTheme()}
              aria-pressed={theme === 'dark'}
            >
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M11.5 8.5A5 5 0 0 1 5.5 2.5a5.002 5.002 0 1 0 6 6z"
                  stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Dark
            </button>
          </div>
        </Row>

        <Row label="Default currency" hint="Display currency for portfolio totals">
          <select
            className="settings-select"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            <option value="USD">USD — US Dollar</option>
            <option value="GBP">GBP — British Pound</option>
            <option value="EUR">EUR — Euro</option>
            <option value="JPY">JPY — Japanese Yen</option>
          </select>
        </Row>

        <Row label="Compact numbers" hint="Show $1.2M instead of $1,200,000">
          <Toggle on={compactNumbers} onChange={() => setCompactNumbers(v => !v)} />
        </Row>

        <Row label="Show unrealised P&L" hint="Display P&L column in holdings table">
          <Toggle on={showPnl} onChange={() => setShowPnl(v => !v)} />
        </Row>
      </Section>

      {/* ── Connected Accounts ── */}
      <Section title="Connected Accounts" description="Manage your bank and brokerage connections.">
        {connectors.length > 0 && (
          <div className="connector-list">
            {connectors.map((c) => (
              <ConnectorCard
                key={c.id}
                connector={c}
                onRemove={() => setConnectors(prev => prev.filter(x => x.id !== c.id))}
              />
            ))}
          </div>
        )}

        {addOpen ? (
          <div className="connector-add-panel">
            <div className="connector-add-panel__title">Choose an integration</div>
            <div className="connector-add-grid">
              {AVAILABLE_INTEGRATIONS.map((intg) => (
                <button
                  key={intg.name}
                  className="connector-add-item"
                  onClick={() => setAddOpen(false)}
                >
                  <span className="connector-add-item__name">{intg.name}</span>
                  <span className="connector-add-item__desc faint">{intg.desc}</span>
                </button>
              ))}
            </div>
            <button className="settings-btn" onClick={() => setAddOpen(false)}>Cancel</button>
          </div>
        ) : (
          <button className="settings-add-connector-btn" onClick={() => setAddOpen(true)}>
            <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
              <path d="M6.5 1v11M1 6.5h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            Add connection
          </button>
        )}
      </Section>

      {/* ── Notifications ── */}
      <Section title="Notifications" description="Control which alerts and digests you receive.">
        <Row label="Price alerts" hint="Notify when a holding moves more than 5%">
          <Toggle on={priceAlerts} onChange={() => setPriceAlerts(v => !v)} />
        </Row>
        <Row label="Daily summary" hint="End-of-day portfolio email">
          <Toggle on={dailySummary} onChange={() => setDailySummary(v => !v)} />
        </Row>
        <Row label="News digest" hint="Morning briefing for your holdings">
          <Toggle on={newsDigest} onChange={() => setNewsDigest(v => !v)} />
        </Row>
        <Row label="Trade confirmations" hint="Email on every executed order">
          <Toggle on={tradeConfirms} onChange={() => setTradeConfirms(v => !v)} />
        </Row>
      </Section>

      {/* ── Security ── */}
      <Section title="Security">
        <Row label="Two-factor authentication" hint={twoFactor ? 'Enabled via authenticator app' : 'Adds a second step at login'}>
          <Toggle on={twoFactor} onChange={() => setTwoFactor(v => !v)} />
        </Row>
        <Row label="Login alerts" hint="Email when a new session starts">
          <Toggle on={sessionAlerts} onChange={() => setSessionAlerts(v => !v)} />
        </Row>
        <Row label="Password">
          <DummyBtn>Change password</DummyBtn>
        </Row>
        <Row label="Active sessions" hint="2 devices currently signed in">
          <DummyBtn>Manage sessions</DummyBtn>
        </Row>
      </Section>

      {/* ── Data & Privacy ── */}
      <Section title="Data & Privacy">
        <Row label="Export portfolio data" hint="Download a CSV of all holdings and trades">
          <DummyBtn>Export CSV</DummyBtn>
        </Row>
        <Row label="Export tax report" hint="Realised gains report for the current tax year">
          <DummyBtn>Export PDF</DummyBtn>
        </Row>
        <Row label="Delete account" hint="Permanently remove your account and all data">
          <DummyBtn variant="danger">Delete account</DummyBtn>
        </Row>
      </Section>

      <p className="settings-version faint">openmarket · v0.1.0-demo</p>
    </div>
  );
}
