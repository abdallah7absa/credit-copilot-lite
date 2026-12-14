import { useState } from 'react';
import type { Session } from './api';
import { Applications } from './Applications';
import { Ask } from './Ask';
import { Assessments } from './Assessments';
import { ROLE_LABELS } from './format';
import { Login } from './Login';

const TABS = ['Ask', 'Applications', 'Decisions'] as const;

export function App() {
  // The token lives in memory only, so reloading the page logs out.
  const [session, setSession] = useState<Session>();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Ask');

  if (!session) return <Login onLogin={setSession} />;

  return (
    <>
      <header className="app-header">
        <div className="inner">
          <span className="brand">
            Credit <span>Copilot</span> Lite
          </span>
          <nav className="tabs" aria-label="Sections">
            {TABS.map((name) => (
              <button
                key={name}
                className="tab"
                aria-current={tab === name ? 'page' : undefined}
                onClick={() => setTab(name)}
              >
                {name}
              </button>
            ))}
          </nav>
          <div className="user">
            <div>
              <strong>{session.username}</strong>
              <small>{ROLE_LABELS[session.role]}</small>
            </div>
            <button className="btn small" onClick={() => setSession(undefined)}>
              Log out
            </button>
          </div>
        </div>
      </header>
      <main>
        {tab === 'Ask' && <Ask session={session} />}
        {tab === 'Applications' && <Applications session={session} />}
        {tab === 'Decisions' && <Assessments session={session} />}
      </main>
    </>
  );
}
