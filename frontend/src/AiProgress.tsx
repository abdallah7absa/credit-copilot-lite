import { useEffect, useState } from 'react';
import { Icon } from './Icon';

/**
 * Shows what the AI is doing while a request runs. The API answers in one piece, so the steps
 * follow the pipeline's order on a timer; the last one stays active until the answer arrives.
 */
export function AiProgress({
  title,
  steps,
  stepMs = 2200,
  compact = false,
}: {
  title: string;
  steps: string[];
  stepMs?: number;
  compact?: boolean;
}) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Date.now() - started), 200);
    return () => clearInterval(timer);
  }, []);

  const current = Math.min(Math.floor(elapsed / stepMs), steps.length - 1);

  return (
    <div className={`ai-progress${compact ? ' compact' : ''}`} role="status" aria-live="polite">
      <div className="ai-progress-head">
        <span className="ai-orb" aria-hidden />
        <strong>{title}</strong>
        <span className="ai-timer">{(elapsed / 1000).toFixed(1)} s</span>
      </div>
      <ol className="ai-steps">
        {steps.map((step, i) => (
          <li key={step} className={i < current ? 'done' : i === current ? 'active' : ''}>
            <span className="ai-step-mark" aria-hidden>
              {i < current ? (
                <Icon name="check" size={12} />
              ) : (
                i === current && <span className="spinner" />
              )}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <span className="visually-hidden">{steps[current]}</span>
    </div>
  );
}

/** Reveals text a few words at a time, like it is being written. Instant with reduced motion. */
export function useTypewriter(text: string, enabled: boolean, onDone?: () => void) {
  const words = text.split(/(\s+)/);
  const instant = !enabled || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [count, setCount] = useState(instant ? words.length : 0);

  const finished = count >= words.length;

  useEffect(() => {
    if (instant || finished) return;
    const timer = setInterval(() => setCount((c) => c + 3), 30);
    return () => clearInterval(timer);
  }, [instant, finished]);

  useEffect(() => {
    if (finished && !instant) onDone?.();
    // Only when the text has been fully revealed.
  }, [finished]);

  return { shown: words.slice(0, count).join(''), finished };
}
