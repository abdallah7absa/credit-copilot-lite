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

export function ApplicationCardSkeleton() {
  return (
    <article className="tile">
      <div className="tile-top">
        <div className="bones">
          <Bone width="45%" height={22} />
          <Bone width="75%" />
          <Bone width="55%" height={12} />
        </div>
        <Bone width={48} height={48} radius={10} />
      </div>
      <div className="row">
        <Bone width={104} height={40} radius={20} />
        <Bone width={92} height={28} radius={14} />
      </div>
    </article>
  );
}

export function PendingCardSkeleton() {
  return (
    <article className="tile">
      <Bone width="40%" height={22} />
      <div className="tile-row">
        <Bone width="55%" />
        <div className="row">
          <Bone width={150} height={28} radius={14} />
          <Bone width={104} height={40} radius={20} />
        </div>
      </div>
    </article>
  );
}

export function AssessmentCardSkeleton() {
  return (
    <article className="panel">
      <div className="panel-head">
        <div className="row">
          <Bone width={88} height={24} />
          <Bone width={84} height={26} radius={8} />
          <Bone width={72} height={26} radius={8} />
        </div>
        <Bone width={260} height={12} />
      </div>
      <div className="panel-body">
        <div className="figures">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="figure bones">
              <Bone width="60%" height={12} />
              <Bone width="80%" height={26} />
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
            <Bone key={i} height={32} radius={8} />
          ))}
        </div>
      </div>
    </article>
  );
}

export function DocumentSkeleton() {
  return (
    <div className="doc-item">
      <Bone width={34} height={34} radius="50%" />
      <span className="doc-text bones">
        <Bone width="70%" />
        <Bone width="90%" height={12} />
      </span>
      <Bone width={64} height={24} radius={8} />
    </div>
  );
}
