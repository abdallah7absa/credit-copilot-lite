import { useState, type FormEvent } from 'react';
import { api, type Session } from './api';
import { useAction } from './useAction';

const DEMO_USERS = [
  { username: 'loan.officer', role: 'Loan Officer', can: 'asks and assesses' },
  { username: 'credit.officer', role: 'Credit Officer', can: 'approves standard cases' },
  { username: 'senior.officer', role: 'Senior Credit Officer', can: 'larger and referred cases' },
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
      <form className="card" onSubmit={submit}>
        <div className="stack">
          <h1 className="brand">
            Credit <span>Copilot</span> Lite
          </h1>
          <p className="muted small">Personal loan underwriting assistant · synthetic data only</p>
        </div>
        <label>
          Username
          <input
            id="username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoFocus
          />
        </label>
        <label>
          Password
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="banner error" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary" disabled={busy || !username || !password}>
          {busy && <span className="spinner" aria-hidden />}
          Log in
        </button>
        <div className="demo-users">
          <p className="muted small">Demo accounts (passwords are in .env):</p>
          {DEMO_USERS.map((user) => (
            <button
              key={user.username}
              type="button"
              className="demo-user"
              onClick={() => setUsername(user.username)}
            >
              <strong>{user.username}</strong>
              <span className="muted">
                {user.role} · {user.can}
              </span>
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
