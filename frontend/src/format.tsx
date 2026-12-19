import type { ReactNode } from 'react';
import type { Session } from './api';

export const money = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });

/** 1250000 -> 1.25M, for headline figures. */
export const compactMoney = (value: number) =>
  value.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 });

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
    .join('')
    .slice(0, 2);

/** loan.officer -> Loan Officer, for greetings. */
export const displayName = (username: string) =>
  username
    .split('.')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

/** Good morning, good afternoon or good evening, by the reader's clock. */
export function greeting(date = new Date()) {
  const hour = date.getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'neutral';

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

/** A coloured dot with its label, so the state never depends on colour alone. */
export function StatusDot({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`status ${tone}`}>
      <span className="status-dot" aria-hidden />
      {children}
    </span>
  );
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
const LONG_DATE = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** 2025-04-03 -> 3 Apr 2025. A plain date has no time zone, so it is read as UTC. */
export const formatDate = (value: string) => DATE.format(new Date(value.slice(0, 10)));

/** An ISO timestamp in the reader's time zone: 14 Dec 2026, 20:28. */
export const formatDateTime = (iso: string) => DATE_TIME.format(new Date(iso));

/** Saturday, 19 December 2026. */
export const formatLongDate = (date = new Date()) => LONG_DATE.format(date);

/** "5 min ago", "3 h ago", or the date when it is older than a week. */
export function timeAgo(iso: string, now = Date.now()) {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return formatDateTime(iso).split(',')[0];
}
