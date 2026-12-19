import { useEffect, useRef, useState } from 'react';
import { api, type Application, type Assessment, type Session } from './api';
import type { Page } from './App';
import { latestByApplication, STATUSES } from './Cards';
import { money, StatusDot } from './format';
import { Icon } from './Icon';

/** Finds an application by its number from anywhere. Press / to focus it. */
export function GlobalSearch({
  session,
  onOpen,
}: {
  session: Session;
  onOpen: (page: Page, id?: string) => void;
}) {
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [data, setData] = useState<{ applications: Application[]; assessments: Assessment[] }>();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, select');
      if (e.key === '/' && !typing) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function load() {
    const [applications, assessments] = await Promise.all([
      api<Application[]>('applications', session),
      api<Assessment[]>('assessments', session),
    ]);
    setData({ applications, assessments });
  }

  const latest = latestByApplication(data?.assessments ?? []);
  const query = term.trim().toLowerCase();
  const results = query
    ? (data?.applications ?? [])
        .filter((a) => `${a.id} ${a.requestedAmount}`.toLowerCase().includes(query))
        .slice(0, 6)
    : [];

  function pick(application: Application) {
    const assessment = latest.get(application.id);
    if (assessment) onOpen('Decisions', assessment.id);
    else onOpen('Applications', application.id);
    setTerm('');
    setOpen(false);
    input.current?.blur();
  }

  return (
    <div className="global-search">
      <label className="search-field">
        <Icon name="search" size={18} />
        <input
          ref={input}
          type="search"
          placeholder="Search applications, e.g. APP-003"
          aria-label="Search applications"
          role="combobox"
          aria-expanded={open && query !== ''}
          aria-controls="search-results"
          value={term}
          onFocus={() => {
            setOpen(true);
            void load();
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            setTerm(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => Math.min(i + 1, results.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter' && results[active]) {
              pick(results[active]);
            } else if (e.key === 'Escape') {
              setTerm('');
              input.current?.blur();
            }
          }}
        />
        <kbd aria-hidden>/</kbd>
      </label>
      {open && query !== '' && (
        <ul className="search-results" id="search-results" role="listbox">
          {results.length === 0 && (
            <li className="search-empty">
              {data ? `No application matches “${term.trim()}”` : 'Searching…'}
            </li>
          )}
          {results.map((a, i) => {
            const assessment = latest.get(a.id);
            const status = assessment
              ? STATUSES[assessment.status]
              : { label: 'Not assessed', tone: 'neutral' as const };
            return (
              <li
                key={a.id}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(a);
                }}
              >
                <span className="search-icon">
                  <Icon name="folder" size={18} />
                </span>
                <span className="search-text">
                  <strong className="code">{a.id}</strong>
                  <small>
                    EGP {money(a.requestedAmount)} · {a.tenorMonths} months
                  </small>
                </span>
                <StatusDot tone={status.tone}>{status.label}</StatusDot>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
