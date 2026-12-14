import { useState, type FormEvent } from 'react';
import { api, type Session } from './api';
import { Brand } from './Brand';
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
      <form className="panel" onSubmit={submit}>
        <div className="login-head">
          <Brand />
          <h2>Sign in to continue</h2>
          <p className="muted small">Personal loan underwriting workspace</p>
        </div>
        <div className="panel-body">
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
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          <button className="btn primary" disabled={busy || !username || !password}>
            {busy && <span className="spinner" aria-hidden />}
            Sign in
          </button>
          <div className="table-wrap">
            <table className="demo-users">
              <thead>
                <tr>
                  <th>Demo user</th>
                  <th>Role</th>
                </tr>
              </thead>
              <tbody>
                {DEMO_USERS.map(([name, role]) => (
                  <tr key={name}>
                    <td>
                      <button type="button" className="link code" onClick={() => setUsername(name)}>
                        {name}
                      </button>
                    </td>
                    <td>{role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">Passwords are set in .env. Synthetic data only.</p>
        </div>
      </form>
    </div>
  );
}
