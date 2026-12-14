import { useEffect, useState } from 'react';
import { api, type Assessment, type Session } from './api';
import { Applications } from './Applications';
import { Ask, type ChatMessage } from './Ask';
import { Assessments } from './Assessments';
import { Brand } from './Brand';
import { ROLE_LABELS } from './format';
import { Home } from './Home';
import { Icon, type IconName } from './Icon';
import { Login } from './Login';
import { applyTheme, type Theme } from './theme';

type Page = 'Home' | 'Assistant' | 'Applications' | 'Decisions';

const NAV: { page: Page; icon: IconName }[] = [
  { page: 'Home', icon: 'home' },
  { page: 'Assistant', icon: 'assistant' },
  { page: 'Applications', icon: 'folder' },
  { page: 'Decisions', icon: 'decisions' },
];

export function App() {
  // The token lives in memory only, so reloading the page signs out.
  const [session, setSession] = useState<Session>();
  const [page, setPage] = useState<Page>('Home');
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 1100);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme as Theme);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [result, setResult] = useState<Assessment>();
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (!session) return;
    void api<Assessment[]>('assessments', session).then((list) =>
      setPending(list.filter((a) => a.status === 'pending_approval').length),
    );
  }, [session, page, result]);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  }

  function signOut() {
    setSession(undefined);
    setChat([]);
    setResult(undefined);
    setPage('Home');
  }

  if (!session) return <Login onLogin={setSession} />;

  return (
    <div className={`shell${collapsed ? ' collapsed' : ''}`}>
      <aside className="nav-drawer">
        <button
          className="icon-btn"
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          onClick={() => setCollapsed(!collapsed)}
        >
          <Icon name={collapsed ? 'menu' : 'menuOpen'} size={24} />
        </button>
        <nav className="nav-items" aria-label="Sections">
          {NAV.map(({ page: name, icon }) => (
            <button
              key={name}
              className="nav-item"
              aria-current={page === name ? 'page' : undefined}
              onClick={() => setPage(name)}
            >
              <span className="nav-icon">
                <Icon name={icon} size={22} />
              </span>
              <span className="nav-label">{name}</span>
            </button>
          ))}
        </nav>
        <div className="nav-foot">
          <div className="nav-user" title={`${session.username} · ${ROLE_LABELS[session.role]}`}>
            <span className="nav-icon">
              <Icon name="person" size={22} />
            </span>
            <span className="nav-label">
              <strong>{session.username}</strong>
              <small>{ROLE_LABELS[session.role]}</small>
            </span>
          </div>
          <button className="nav-item logout" onClick={signOut}>
            <span className="nav-icon">
              <Icon name="logout" size={22} />
            </span>
            <span className="nav-label">Sign out</span>
          </button>
        </div>
      </aside>

      <div className="sheet">
        <header className="sheet-head">
          <Brand />
          <div className="row">
            <button
              className="icon-btn"
              aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
              onClick={toggleTheme}
            >
              <Icon name={theme === 'dark' ? 'light' : 'dark'} size={24} />
            </button>
            <button
              className="icon-btn"
              aria-label={`${pending} assessments awaiting a decision`}
              title="Awaiting decision"
              onClick={() => setPage('Decisions')}
            >
              <Icon name="bell" size={24} />
              {pending > 0 && <span className="count">{pending}</span>}
            </button>
          </div>
        </header>
        <main className="page">
          {page === 'Home' && (
            <Home
              session={session}
              onOpen={setPage}
              onAssessed={(assessment) => {
                setResult(assessment);
                setPage('Applications');
              }}
            />
          )}
          {page === 'Assistant' && <Ask session={session} chat={chat} setChat={setChat} />}
          {page === 'Applications' && (
            <Applications session={session} result={result} setResult={setResult} />
          )}
          {page === 'Decisions' && <Assessments session={session} />}
        </main>
      </div>

      {page !== 'Assistant' && (
        <button
          className="fab"
          aria-label="Open the policy assistant"
          title="Policy assistant"
          onClick={() => setPage('Assistant')}
        >
          <Icon name="assistant" size={24} />
        </button>
      )}
    </div>
  );
}
