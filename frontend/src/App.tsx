import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, SESSION_EXPIRED, type Assessment, type Session } from './api';
import { Applications } from './Applications';
import { Ask, type ChatMessage } from './Ask';
import { Assessments } from './Assessments';
import { Brand } from './Brand';
import { formatLongDate, initials, ROLE_LABELS } from './format';
import { GlobalSearch } from './GlobalSearch';
import { Home } from './Home';
import { Icon, type IconName } from './Icon';
import { Login } from './Login';
import { applyTheme, type Theme } from './theme';

export type Page = 'Overview' | 'Applications' | 'Decisions' | 'Assistant';

/** A page and, for Applications and Decisions, the item it opens: #/decisions/<id>. */
export interface Route {
  page: Page;
  id?: string;
}

const PAGES: Page[] = ['Overview', 'Applications', 'Decisions', 'Assistant'];

function routeFromHash(): Route {
  const [name = '', id] = window.location.hash.replace(/^#\/?/, '').split('/');
  const page = PAGES.find((p) => p.toLowerCase() === name.toLowerCase()) ?? 'Overview';
  return { page, id: id ? decodeURIComponent(id) : undefined };
}

const NAV: { page: Page; icon: IconName; hint: string }[] = [
  { page: 'Overview', icon: 'home', hint: 'Your day at a glance' },
  { page: 'Applications', icon: 'folder', hint: 'Loan applications' },
  { page: 'Decisions', icon: 'decisions', hint: 'Approve or reject' },
  { page: 'Assistant', icon: 'assistant', hint: 'Ask the credit policy' },
];

export function App() {
  // The token lives in memory only, so reloading the page signs out.
  const [session, setSession] = useState<Session>();
  const [route, setRouteState] = useState<Route>(routeFromHash);
  const [expired, setExpired] = useState(false);
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 1200);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme as Theme);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [result, setResult] = useState<Assessment>();
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [indicator, setIndicator] = useState<{ top: number; height: number }>();
  const navRef = useRef<HTMLElement>(null);
  const page = route.page;

  // One highlight slides to the current page instead of each item lighting up on its own.
  useLayoutEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (active) setIndicator({ top: active.offsetTop, height: active.offsetHeight });
  }, [page, session, collapsed]);

  function go(next: Page, id?: string) {
    const hash = `#/${next.toLowerCase()}${id ? `/${encodeURIComponent(id)}` : ''}`;
    if (window.location.hash !== hash) window.location.hash = hash;
    setRouteState({ page: next, id });
    setDrawerOpen(false);
  }

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  // Closing the tab while the AI works or a decision is sent loses the answer on screen.
  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (document.querySelector('.ai-progress, .spinner')) event.preventDefault();
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, []);

  useEffect(() => {
    const onHash = () => setRouteState(routeFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.title = session ? `${page} · Credit Copilot` : 'Sign in · Credit Copilot';
  }, [page, session]);

  useEffect(() => {
    const onExpired = () => {
      setSession(undefined);
      setExpired(true);
    };
    window.addEventListener(SESSION_EXPIRED, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED, onExpired);
  }, []);

  useEffect(() => {
    if (!session) return;
    const refresh = () =>
      api<Assessment[]>('assessments', session)
        .then((list) => setPending(list.filter((a) => a.status === 'pending_approval').length))
        .catch(() => {});
    void refresh();
    // Other officers add and decide assessments too; keep the count honest.
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 30_000);
    return () => clearInterval(timer);
  }, [session, route, result]);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  }

  function signOut() {
    setSession(undefined);
    setChat([]);
    setResult(undefined);
    go('Overview');
  }

  if (!session) {
    return (
      <Login
        notice={expired ? 'Your session has expired. Please sign in again.' : undefined}
        onLogin={(next) => {
          setExpired(false);
          setSession(next);
        }}
      />
    );
  }

  return (
    <div className={`app${collapsed ? ' collapsed' : ''}${drawerOpen ? ' drawer-open' : ''}`}>
      <aside className="sidebar" aria-label="Main navigation">
        <div className="sidebar-top">
          <Brand />
          <button
            className="icon-btn sidebar-toggle"
            aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
            title={collapsed ? 'Expand' : 'Collapse'}
            onClick={() => setCollapsed(!collapsed)}
          >
            <Icon name={collapsed ? 'menu' : 'menuOpen'} size={20} />
          </button>
        </div>

        <nav className="nav" aria-label="Sections" ref={navRef}>
          <span className="nav-section">Workspace</span>
          {indicator && (
            <span
              className="nav-indicator"
              style={{ transform: `translateY(${indicator.top}px)`, height: indicator.height }}
              aria-hidden
            >
              <span className="nav-indicator-shape" />
            </span>
          )}
          {NAV.map(({ page: name, icon, hint }) => (
            <button
              key={name}
              className="nav-item"
              aria-current={page === name ? 'page' : undefined}
              title={collapsed ? `${name}: ${hint}` : undefined}
              onClick={() => go(name)}
            >
              <Icon name={icon} size={20} />
              <span className="nav-label">{name}</span>
              {name === 'Decisions' && pending > 0 && (
                <span className="nav-count" aria-label={`${pending} pending`}>
                  {pending}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="secure-note">
            <Icon name="lock" size={16} />
            <span className="nav-label">Secure session · ends when you close the tab</span>
          </div>
          <div className="user" title={`${session.username} · ${ROLE_LABELS[session.role]}`}>
            <span className="avatar" aria-hidden>
              {initials(session.username)}
            </span>
            <span className="user-text nav-label">
              <strong>{session.username}</strong>
              <small>{ROLE_LABELS[session.role]}</small>
            </span>
            <button
              className="icon-btn on-dark nav-label"
              aria-label="Sign out"
              title="Sign out"
              onClick={signOut}
            >
              <Icon name="logout" size={18} />
            </button>
          </div>
          <button className="nav-item collapsed-only" onClick={signOut} title="Sign out">
            <Icon name="logout" size={20} />
          </button>
        </div>
      </aside>
      <div className="scrim" onClick={() => setDrawerOpen(false)} aria-hidden />

      <div className="main">
        <header className="topbar">
          <button
            className="icon-btn mobile-only"
            aria-label="Open navigation"
            onClick={() => setDrawerOpen(true)}
          >
            <Icon name="menu" size={22} />
          </button>
          <GlobalSearch session={session} onOpen={go} />
          <div className="topbar-end">
            <span className="today">
              <Icon name="clock" size={16} />
              {formatLongDate()}
            </span>
            <button
              className="icon-btn"
              aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
              onClick={toggleTheme}
            >
              <Icon name={theme === 'dark' ? 'light' : 'dark'} size={20} />
            </button>
            <button
              className="icon-btn"
              aria-label={`${pending} assessments awaiting a decision`}
              title="Awaiting decision"
              onClick={() => go('Decisions')}
            >
              <Icon name="bell" size={20} />
              {pending > 0 && <span className="dot-count">{pending}</span>}
            </button>
            <span className="topbar-divider" aria-hidden />
            <div className="topbar-user">
              <span className="avatar small" aria-hidden>
                {initials(session.username)}
              </span>
              <span className="topbar-user-text">
                <strong>{session.username}</strong>
                <small>{ROLE_LABELS[session.role]}</small>
              </span>
            </div>
          </div>
        </header>

        {!online && (
          <div className="offline-banner" role="alert">
            <Icon name="warning" size={18} />
            You are offline. Nothing can be assessed, approved or asked until the connection
            returns.
          </div>
        )}
        <main className={`page page-${page.toLowerCase()}`}>
          {page === 'Overview' && <Home session={session} onOpen={go} />}
          {page === 'Assistant' && <Ask session={session} chat={chat} setChat={setChat} />}
          {page === 'Applications' && (
            <Applications
              session={session}
              highlight={route.id}
              result={result}
              setResult={setResult}
              onOpen={go}
            />
          )}
          {page === 'Decisions' && (
            <Assessments
              session={session}
              selectedId={route.id}
              onSelect={(id) => go('Decisions', id)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
