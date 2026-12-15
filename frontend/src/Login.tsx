import { useState, type FormEvent } from 'react';
import { api, type Session } from './api';
import { Icon, type IconName } from './Icon';
import { useAction } from './useAction';

const DEMO_USERS = ['loan.officer', 'credit.officer', 'senior.officer'];

const FEATURES: [IconName, string][] = [
  ['assistant', 'A policy assistant that answers only with cited clauses'],
  ['chart', 'Installment, DBR and eligibility calculated by code'],
  ['rules', 'Every rule checked against the policy edition in force'],
  ['shield', 'Four-eyes approval within each officer’s authority'],
];

export function Login({
  notice,
  onLogin,
}: {
  notice?: string;
  onLogin: (session: Session) => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const { busy, error, run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () =>
      onLogin(await api<Session>('auth/login', undefined, { username, password })),
    );
  }

  return (
    <div className="login">
      <aside className="login-brand">
        <div className="login-brand-inner">
          <img src="/logo.png" alt="" className="login-brand-logo" />
          <h1 className="wordmark">Credit Copilot</h1>
          <p className="tagline">Personal loan underwriting for Delta Commercial Bank</p>
          <ul className="features">
            {FEATURES.map(([icon, text]) => (
              <li key={text}>
                <span className="feature-icon">
                  <Icon name={icon} size={18} />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <section className="login-side">
        <form className="login-form" onSubmit={submit}>
          <div className="login-form-brand">
            <img src="/logo.png" alt="" />
            <span className="wordmark">Credit Copilot</span>
          </div>
          <div className="login-heading">
            <h1>Sign in</h1>
            <p className="muted">Use your officer account to continue.</p>
          </div>
          {notice && !error && <p className="notice warn">{notice}</p>}
          <label className="field">
            <span>Username</span>
            <input
              id="username"
              type="text"
              autoComplete="username"
              placeholder="loan.officer"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus
            />
          </label>
          <label className="field">
            <span>Password</span>
            <span className="input-with-action">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
              />
              <button
                type="button"
                className="icon-btn small"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword(!showPassword)}
              >
                <Icon name={showPassword ? 'visibilityOff' : 'visibility'} size={20} />
              </button>
            </span>
            {capsLock && <small className="field-hint warn">Caps Lock is on</small>}
          </label>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          <button className="btn primary wide" disabled={busy || !username || !password}>
            {busy ? <span className="spinner" aria-hidden /> : <Icon name="login" size={18} />}
            Sign in
          </button>
          <hr />
          <p className="demo-line">
            Demo accounts:{' '}
            {DEMO_USERS.map((name, i) => (
              <span key={name}>
                <button type="button" className="link strong" onClick={() => setUsername(name)}>
                  {name}
                </button>
                {i < DEMO_USERS.length - 1 && ' · '}
              </span>
            ))}
          </p>
          <p className="footnote">
            Passwords are set in .env · Synthetic data · Credit Copilot 2026
          </p>
        </form>
      </section>
    </div>
  );
}
