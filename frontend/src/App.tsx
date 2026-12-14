import { useState } from 'react';
import type { Session } from './api';
import { Applications } from './Applications';
import { Ask } from './Ask';
import { Assessments } from './Assessments';
import { Login } from './Login';

const TABS = ['Ask', 'Applications', 'Decisions'] as const;

export function App() {
  // The token lives in memory only, so reloading the page logs out.
  const [session, setSession] = useState<Session>();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Ask');

  if (!session) return <Login onLogin={setSession} />;

  return (
    <>
      <h1>Credit Copilot Lite</h1>
      <nav>
        {TABS.map((name) => (
          <button key={name} onClick={() => setTab(name)} disabled={tab === name}>
            {name}
          </button>
        ))}
        <span>
          {session.username} ({session.role.replaceAll('_', ' ')})
        </span>
        <button onClick={() => setSession(undefined)}>Log out</button>
      </nav>
      {tab === 'Ask' && <Ask session={session} />}
      {tab === 'Applications' && <Applications session={session} />}
      {tab === 'Decisions' && <Assessments session={session} />}
    </>
  );
}
