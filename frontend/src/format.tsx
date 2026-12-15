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

const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** 2025-04-03 -> 3 Apr 2025. A plain date has no time zone, so it is read as UTC. */
export const formatDate = (value: string) => DATE.format(new Date(value.slice(0, 10)));

/** An ISO timestamp in the reader's time zone: 14 Dec 2026, 20:28. */
export const formatDateTime = (iso: string) => DATE_TIME.format(new Date(iso));
