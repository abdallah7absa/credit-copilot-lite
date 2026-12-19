import { useState, type FormEvent } from 'react';
import { api, type Session } from './api';
import { Icon, type IconName } from './Icon';
import { useAction } from './useAction';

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
        <svg className="login-pattern" viewBox="0 0 600 800" preserveAspectRatio="none" aria-hidden>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <path
              key={i}
              d={`M${-40 + i * 34} 820 C ${160 + i * 30} ${560 - i * 20}, ${40 + i * 40} ${300 - i * 10}, ${420 + i * 24} -20`}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
            />
          ))}
        </svg>
        <div className="login-brand-top">
          <img src="/logo.png" alt="" className="login-brand-logo" />
          <div>
            <span className="login-bank">Delta Commercial Bank</span>
            <span className="login-product">Credit Copilot</span>
          </div>
        </div>
        <div className="login-brand-inner">
          <span className="eyebrow on-dark">Personal lending</span>
          <h1>Underwriting you can explain, clause by clause.</h1>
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
        <p className="login-brand-foot">Internal system · authorised bank staff only</p>
      </aside>

      <section className="login-side">
        <form className="login-form" onSubmit={submit}>
          <div className="login-form-brand">
            <img src="/logo.png" alt="" />
            <span>
              <strong>Credit Copilot</strong>
              <small>Delta Commercial Bank</small>
            </span>
          </div>
          <div className="login-heading">
            <h2>Sign in</h2>
            <p className="muted">Use your officer account to continue.</p>
          </div>
          {notice && !error && (
            <p className="notice warn">
              <Icon name="clock" size={18} />
              {notice}
            </p>
          )}
          <label className="field">
            <span>Username</span>
            <span className="input-with-icon">
              <Icon name="person" size={18} />
              <input
                id="username"
                type="text"
                autoComplete="username"
                placeholder="e.g. credit.officer"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoFocus
              />
            </span>
          </label>
          <label className="field">
            <span>Password</span>
            <span className="input-with-icon">
              <Icon name="lock" size={18} />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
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
                <Icon name={showPassword ? 'visibilityOff' : 'visibility'} size={18} />
              </button>
            </span>
            {capsLock && (
              <small className="field-hint warn">
                <Icon name="warning" size={14} />
                Caps Lock is on
              </small>
            )}
          </label>
          {error && (
            <p className="notice error" role="alert">
              <Icon name="error" size={18} />
              {error}
            </p>
          )}
          <button className="btn primary wide large" disabled={busy || !username || !password}>
            {busy ? <span className="spinner" aria-hidden /> : <Icon name="login" size={18} />}
            Sign in
          </button>
          <div className="login-secure">
            <Icon name="shield" size={16} />
            <span>
              Your session lives in this tab only: closing or reloading it signs you out. Repeated
              failed attempts lock the account for 15 minutes.
            </span>
          </div>
          <p className="footnote">Synthetic data · Credit Copilot 2026</p>
        </form>
      </section>
    </div>
  );
}
