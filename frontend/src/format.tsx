import type { Session } from './api';

export const money = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });

export const percent = (ratio: number) => `${(ratio * 100).toFixed(2)}%`;

export const ROLE_LABELS: Record<Session['role'], string> = {
  loan_officer: 'Loan Officer',
  credit_officer: 'Credit Officer',
  senior_credit_officer: 'Senior Credit Officer',
};

export const roleLabel = (role: string) => ROLE_LABELS[role as Session['role']] ?? role;

/** loan.officer -> LO, for avatars. */
export const initials = (username: string) =>
  username
    .split('.')
    .map((part) => part[0]?.toUpperCase())
    .join('');

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'neutral';

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
