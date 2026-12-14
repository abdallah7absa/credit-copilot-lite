import { useState } from 'react';
import type { Session } from './api';
import { Applications } from './Applications';
import { Ask } from './Ask';
import { Assessments } from './Assessments';
import { Brand } from './Brand';
import { initials, ROLE_LABELS } from './format';
import { Icon, type IconName } from './Icon';
import { Login } from './Login';

const TABS: { name: 'Policy' | 'Applications' | 'Decisions'; icon: IconName }[] = [
  { name: 'Policy', icon: 'policy' },
  { name: 'Applications', icon: 'folder' },
  { name: 'Decisions', icon: 'decisions' },
];

export function App() {
  // The token lives in memory only, so reloading the page signs out.
  const [session, setSession] = useState<Session>();
  const [tab, setTab] = useState<(typeof TABS)[number]['name']>('Policy');

  if (!session) return <Login onLogin={setSession} />;

  return (
    <>
      <header className="app-bar">
        <div className="app-bar-row">
          <Brand />
          <div className="user">
            <span className="avatar" aria-hidden>
              {initials(session.username)}
            </span>
            <span className="user-text">
              <strong>{session.username}</strong>
              <small>{ROLE_LABELS[session.role]}</small>
            </span>
            <button className="btn text" onClick={() => setSession(undefined)}>
              <Icon name="logout" size={18} />
              Sign out
            </button>
          </div>
        </div>
        <nav className="tabs" aria-label="Sections">
          {TABS.map(({ name, icon }) => (
            <button
              key={name}
              className="tab"
              aria-current={tab === name ? 'page' : undefined}
              onClick={() => setTab(name)}
            >
              <Icon name={icon} size={22} />
              {name}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {tab === 'Policy' && <Ask session={session} />}
        {tab === 'Applications' && <Applications session={session} />}
        {tab === 'Decisions' && <Assessments session={session} />}
      </main>
    </>
  );
}
