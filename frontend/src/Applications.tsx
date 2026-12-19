import { useEffect, useRef, useState } from 'react';
import { api, type Application, type Assessment, type Session } from './api';
import type { Page } from './App';
import { AiProgress } from './AiProgress';
import { AssessmentCard } from './AssessmentCard';
import {
  CardHeader,
  EmptyState,
  FilterTabs,
  NOT_ASSESSED,
  PageHeader,
  RECOMMENDATIONS,
  recommendationOf,
  STATUSES,
  withLatest,
} from './Cards';
import { Badge, compactMoney, formatDate, money, StatusDot } from './format';
import { Icon } from './Icon';
import { TableSkeleton } from './Skeleton';
import { useToast } from './Toast';
import { useAction } from './useAction';

type Filter = 'all' | 'new' | 'assessed';

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

/** The assessment pipeline, in the order the backend runs it. */
const ASSESS_STEPS = [
  'Reading the application pack',
  'Extracting the applicant’s details',
  'Checking every rule against the policy in force',
  'Calculating installment, DBR and eligibility',
  'Drafting the credit memo',
];

export function Applications({
  session,
  highlight,
  result,
  setResult,
  onOpen,
}: {
  session: Session;
  highlight?: string;
  result?: Assessment;
  setResult: (assessment?: Assessment) => void;
  onOpen: (page: Page, id?: string) => void;
}) {
  const [applications, setApplications] = useState<Application[]>();
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [assessingId, setAssessingId] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const resultRef = useRef<HTMLDivElement>(null);
  const { busy, error, run } = useAction();
  const toast = useToast();

  useEffect(() => {
    void api<Application[]>('applications', session).then(setApplications);
    void api<Assessment[]>('assessments', session).then(setAssessments);
  }, [session, result]);

  useEffect(() => {
    if (result || assessingId) {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [result, assessingId]);

  useEffect(() => {
    if (highlight && applications) {
      document
        .querySelector(`[data-app="${CSS.escape(highlight)}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlight, applications]);

  const upload = (file: File) =>
    run(async () => {
      // Checked here for a quick, clear answer; the server checks again.
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        throw new Error(`${file.name} is not a PDF. Upload the application pack as one PDF file.`);
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        throw new Error(`${file.name} is larger than 2 MB. Compress it or split the scan.`);
      }
      if (file.size === 0) throw new Error(`${file.name} is empty.`);
      const body = new FormData();
      body.append('file', file);
      const { id } = await api<{ id: string }>('applications', session, body);
      setApplications(await api('applications', session));
      toast(`${id} uploaded. You can assess it now.`);
    });

  const assess = (id: string) =>
    run(async () => {
      setAssessingId(id);
      setResult(undefined);
      try {
        const assessment = await api<Assessment>(
          `applications/${id}/assess`,
          session,
          undefined,
          'POST',
        );
        setResult(assessment);
        const label = RECOMMENDATIONS[assessment.recommendation]?.label ?? 'done';
        toast(`${id} assessed: ${label}. Saved for approval.`);
      } finally {
        setAssessingId(undefined);
      }
    });

  const rows = applications ? withLatest(applications, assessments) : [];
  const filters: Record<Filter, { label: string; test: (r: (typeof rows)[number]) => boolean }> = {
    all: { label: 'All', test: () => true },
    new: { label: 'Not assessed', test: (r) => !r.latest },
    assessed: { label: 'Assessed', test: (r) => r.latest !== undefined },
  };
  const term = search.trim().toLowerCase();
  const shown = rows
    .filter(filters[filter].test)
    .filter((r) => !term || r.application.id.toLowerCase().includes(term));
  const total = (applications ?? []).reduce((sum, a) => sum + a.requestedAmount, 0);

  const fileInput = (
    <input
      type="file"
      accept="application/pdf"
      hidden
      disabled={busy}
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) void upload(file);
      }}
    />
  );

  return (
    <>
      <PageHeader
        eyebrow="Lending"
        title="Applications"
        subtitle={
          applications
            ? `${applications.length} personal loan applications · EGP ${compactMoney(total)} requested. Assess one to get a recommendation and a credit memo.`
            : 'Personal loan applications received from customers.'
        }
      >
        <label className={`btn primary${busy ? ' disabled' : ''}`}>
          <Icon name="upload" size={18} />
          Upload application
          {fileInput}
        </label>
      </PageHeader>

      {error && (
        <p className="notice error" role="alert">
          <Icon name="error" size={18} />
          {error}
        </p>
      )}

      <section className="card">
        <div className="card-toolbar">
          <FilterTabs
            label="Filter"
            value={filter}
            onChange={setFilter}
            options={(Object.keys(filters) as Filter[]).map((key) => ({
              key,
              label: filters[key].label,
              count: applications ? rows.filter(filters[key].test).length : undefined,
            }))}
          />
          <label className="search-field compact">
            <Icon name="search" size={18} />
            <input
              type="search"
              placeholder="Filter by number"
              aria-label="Filter applications by number"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        {!applications ? (
          <TableSkeleton rows={5} columns={6} />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={term ? 'search' : 'folder'}
            title={term ? 'No match' : 'No applications'}
          >
            {term
              ? `No application number contains “${search.trim()}”.`
              : 'Upload an application pack as a PDF to start.'}
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Application</th>
                  <th className="hide-md">Received</th>
                  <th className="num">Amount, EGP</th>
                  <th className="num hide-sm">Tenor</th>
                  <th>Latest result</th>
                  <th>Status</th>
                  <th className="actions-col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map(({ application: a, latest }) => {
                  const status = latest ? STATUSES[latest.status] : NOT_ASSESSED;
                  const assessing = assessingId === a.id;
                  return (
                    <tr
                      key={a.id}
                      data-app={a.id}
                      className={assessing ? 'assessing' : highlight === a.id ? 'highlight' : ''}
                    >
                      <td>
                        <span className="app-id">
                          <span className="doc-icon">
                            <Icon name="document" size={16} />
                          </span>
                          <span>
                            <span className="cell-main code">{a.id}</span>
                            <span className="cell-sub">Personal loan</span>
                          </span>
                        </span>
                      </td>
                      <td className="hide-md nowrap">{formatDate(a.applicationDate)}</td>
                      <td className="num">
                        <span className="cell-main">{money(a.requestedAmount)}</span>
                      </td>
                      <td className="num hide-sm">{a.tenorMonths} mo</td>
                      <td>
                        {latest ? (
                          <Badge tone={recommendationOf(latest).tone}>
                            {recommendationOf(latest).label}
                          </Badge>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <StatusDot tone={status.tone}>{status.label}</StatusDot>
                      </td>
                      <td className="actions-col">
                        <div className="row-actions">
                          {latest && (
                            <button
                              className="btn ghost small"
                              onClick={() => onOpen('Decisions', latest.id)}
                            >
                              View
                            </button>
                          )}
                          {latest && ['approved', 'issued'].includes(latest.status) ? (
                            <span
                              className="locked-note"
                              title="An approved offer cannot be assessed again"
                            >
                              <Icon name="lock" size={14} />
                              Offer {latest.status}
                            </span>
                          ) : (
                            <button
                              className={`btn small ${latest ? 'secondary' : 'primary'}`}
                              onClick={() => void assess(a.id)}
                              disabled={busy}
                            >
                              {assessing ? (
                                <span className="spinner" aria-hidden />
                              ) : (
                                <Icon name={latest ? 'refresh' : 'play'} size={16} />
                              )}
                              {assessing ? 'Assessing' : latest ? 'Re-assess' : 'Assess'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <label
          className={`dropzone${dragging ? ' active' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files[0];
            if (file) void upload(file);
          }}
        >
          <span className="doc-icon large">
            <Icon name="upload" size={20} />
          </span>
          <span>
            <strong>Drop an application pack here</strong>
            <small>or click to choose a PDF · up to 2 MB</small>
          </span>
          {fileInput}
        </label>
      </section>

      <div ref={resultRef} className="scroll-target">
        {(result || assessingId) && (
          <section className="stack">
            <CardHeader title="Assessment result" subtitle="Saved with status Pending" />
            {result ? (
              <AssessmentCard assessment={result}>
                <div className="next-step">
                  <Icon name="info" size={18} />
                  <span>An authorised officer decides on the Decisions page.</span>
                  <button
                    className="btn secondary small push-end"
                    onClick={() => onOpen('Decisions', result.id)}
                  >
                    Open in Decisions
                    <Icon name="arrow" size={16} />
                  </button>
                </div>
              </AssessmentCard>
            ) : (
              <div className="card ai-card">
                <AiProgress title={`Assessing ${assessingId}`} steps={ASSESS_STEPS} stepMs={2400} />
                <p className="muted small ai-card-note">
                  You can keep working; the result appears here and is saved for approval.
                </p>
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}
