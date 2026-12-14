import { useState, type FormEvent } from 'react';
import { api, type Session } from './api';
import { initials } from './format';
import { Icon } from './Icon';
import { useAction } from './useAction';

const DEMO_USERS = [
  ['loan.officer', 'Loan Officer'],
  ['credit.officer', 'Credit Officer'],
  ['senior.officer', 'Senior Credit Officer'],
];

export function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () =>
      onLogin(await api<Session>('auth/login', undefined, { username, password })),
    );
  }

  return (
    <div className="login">
      <form className="card login-card" onSubmit={submit}>
        <div className="login-head">
          <span className="login-icon">
            <Icon name="bank" size={28} />
          </span>
          <h1>Sign in</h1>
          <p className="muted">Credit Copilot · Delta Commercial Bank (fictional)</p>
        </div>
        <label className="field">
          <span>Username</span>
          <input
            id="username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoFocus
          />
        </label>
        <label className="field">
          <span>Password</span>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary wide" disabled={busy || !username || !password}>
          {busy && <span className="spinner" aria-hidden />}
          Sign in
        </button>
        <div>
          <p className="overline">Demo accounts</p>
          <ul className="list">
            {DEMO_USERS.map(([name, role]) => (
              <li key={name}>
                <button
                  type="button"
                  className="list-item"
                  aria-pressed={username === name}
                  onClick={() => setUsername(name)}
                >
                  <span className="avatar" aria-hidden>
                    {initials(name)}
                  </span>
                  <span className="user-text">
                    <strong>{name}</strong>
                    <small>{role}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="muted small">Passwords are set in .env. Synthetic data only.</p>
        </div>
      </form>
    </div>
  );
}
