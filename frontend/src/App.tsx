import { useState } from 'react';
import type { Session } from './api';
import { Applications } from './Applications';
import { Ask } from './Ask';
import { Assessments } from './Assessments';
import { Brand } from './Brand';
import { ROLE_LABELS } from './format';
import { Login } from './Login';

const TABS = ['Policy', 'Applications', 'Decisions'] as const;

export function App() {
  // The token lives in memory only, so reloading the page signs out.
  const [session, setSession] = useState<Session>();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Policy');

  if (!session) return <Login onLogin={setSession} />;

  return (
    <>
      <header className="app-header">
        <div className="inner">
          <Brand />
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
            <span>
              {session.username} <span className="role">· {ROLE_LABELS[session.role]}</span>
            </span>
            <button className="btn small" onClick={() => setSession(undefined)}>
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main>
        {tab === 'Policy' && <Ask session={session} />}
        {tab === 'Applications' && <Applications session={session} />}
        {tab === 'Decisions' && <Assessments session={session} />}
      </main>
    </>
  );
}
