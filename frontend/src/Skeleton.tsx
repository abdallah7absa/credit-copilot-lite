import type { CSSProperties, ReactNode } from 'react';

/** A grey placeholder shaped like the content that is still loading. */
function Bone({
  width = '100%',
  height = 14,
  radius,
}: {
  width?: CSSProperties['width'];
  height?: number;
  radius?: number | string;
}) {
  return <span className="bone" style={{ width, height, borderRadius: radius }} />;
}

/** Announces "Loading" once to screen readers; the placeholders themselves are hidden from them. */
export function Loading({ count, children }: { count: number; children: ReactNode }) {
  return (
    <div className="skeleton-group" role="status">
      <span className="visually-hidden">Loading</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton-group" aria-hidden>
          {children}
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows, columns }: { rows: number; columns: number }) {
  return (
    <div className="table-skeleton" role="status">
      <span className="visually-hidden">Loading</span>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="table-skeleton-row" aria-hidden>
          <span className="bones">
            <Bone width={84} height={14} />
            <Bone width={110} height={10} />
          </span>
          {Array.from({ length: columns - 1 }, (_, c) => (
            <Bone key={c} width={`${50 + ((r + c) % 3) * 15}%`} height={12} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="queue-items" role="status">
      <span className="visually-hidden">Loading</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="queue-item bones" aria-hidden>
          <span className="row" style={{ justifyContent: 'space-between' }}>
            <Bone width={80} height={16} />
            <Bone width={64} height={22} radius={6} />
          </span>
          <Bone width="50%" height={14} />
          <Bone width="80%" height={10} />
        </div>
      ))}
    </div>
  );
}

export function AssessmentCardSkeleton() {
  return (
    <article className="card assessment">
      <div className="assessment-head">
        <div className="bones">
          <Bone width={110} height={10} />
          <Bone width={220} height={26} />
          <Bone width={280} height={12} />
        </div>
        <div className="bones" style={{ width: 180 }}>
          <Bone width="70%" height={10} />
          <Bone height={30} />
        </div>
      </div>
      <div className="assessment-body">
        <div className="figures">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="figure bones">
              <Bone width="60%" height={12} />
              <Bone width="80%" height={24} />
            </div>
          ))}
        </div>
        <div className="bones">
          <Bone width="96%" />
          <Bone width="88%" />
          <Bone width="64%" />
        </div>
        <div className="bones">
          {[0, 1, 2, 3].map((i) => (
            <Bone key={i} height={36} radius={8} />
          ))}
        </div>
      </div>
    </article>
  );
}

export function DocumentSkeleton() {
  return (
    <div className="doc-item">
      <Bone width={36} height={36} radius={10} />
      <span className="doc-text bones">
        <Bone width="70%" />
        <Bone width="90%" height={10} />
      </span>
    </div>
  );
}
