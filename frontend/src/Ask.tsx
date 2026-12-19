import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  api,
  type Answer,
  type IngestionReport,
  type KnowledgeDocument,
  type Session,
} from './api';
import { Badge } from './format';
import { AiProgress, useTypewriter } from './AiProgress';
import { Icon } from './Icon';
import { DocumentSkeleton, Loading } from './Skeleton';
import { useAction } from './useAction';

const EXAMPLES = [
  'What is the maximum debt burden ratio?',
  'What was the maximum debt burden ratio under the 2024 policy?',
  'Up to what amount may a Credit Officer approve?',
  "What is the bank's policy on crypto-backed loans?",
];

/** Why an answer was withheld, in words an officer can act on. */
const REFUSALS: Record<string, string> = {
  no_chunk_above_threshold: 'Nothing in the policy documents is close enough to this question.',
  not_in_passages: 'The passages found do not answer this question.',
  unsupported_number:
    'The draft answer contained a figure that is not in the policy, so it was withheld.',
  invalid_llm_output: 'The AI’s reply could not be checked, so it was withheld. Try rephrasing.',
};

const MAX_QUESTION = 500;

const THINKING = [
  'Searching the policy documents',
  'Reading the most relevant clauses',
  'Writing an answer with citations',
];

const today = new Date().toISOString().slice(0, 10);

export interface ChatMessage {
  id: number;
  question: string;
  answer?: Answer;
  error?: string;
  /** True until a newly arrived answer has been typed out once. */
  fresh?: boolean;
}

/** The chat history is kept by the parent so it survives switching pages. */
export function Ask({
  session,
  chat,
  setChat,
}: {
  session: Session;
  chat: ChatMessage[];
  setChat: (update: (chat: ChatMessage[]) => ChatMessage[]) => void;
}) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const messages = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messages.current?.scrollTo({ top: messages.current.scrollHeight, behavior: 'smooth' });
  }, [chat]);

  async function ask(text: string) {
    if (busy || text.length < 3) return;
    const id = Date.now();
    setQuestion('');
    setBusy(true);
    setChat((c) => [...c, { id, question: text }]);
    const update = (patch: Partial<ChatMessage>) =>
      setChat((c) => c.map((m) => (m.id === id ? { ...m, ...patch } : m)));
    try {
      update({ answer: await api<Answer>('ask', session, { question: text }), fresh: true });
    } catch (error) {
      update({ error: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(question.trim());
  }

  return (
    <div className="assistant">
      <PolicyDocuments session={session} />
      <section className="card chat">
        <header className="chat-head">
          <span className="avatar brand-avatar" aria-hidden>
            <Icon name="assistant" size={18} />
          </span>
          <div>
            <h2>Policy assistant</h2>
            <span className="online">Answers with citations only</span>
          </div>
          {chat.length > 0 && (
            <button
              className="btn text small push-end"
              disabled={busy}
              onClick={() => setChat(() => [])}
            >
              <Icon name="refresh" size={18} />
              New conversation
            </button>
          )}
        </header>
        <div className="messages" ref={messages} aria-live="polite">
          {chat.length === 0 && (
            <div className="chat-welcome">
              <span className="welcome-icon">
                <Icon name="assistant" size={28} />
              </span>
              <h3>How can I help with the credit policy?</h3>
              <p className="muted">
                Answers come only from the policy documents, with the clause they are based on.
                Questions outside the policy are refused.
              </p>
              <div className="suggestion-grid">
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    className="suggestion"
                    disabled={busy}
                    onClick={() => void ask(example)}
                  >
                    <Icon name="search" size={16} />
                    <span>{example}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {chat.map((m) => (
            <Fragment key={m.id}>
              <div className="bubble-row out">
                <p className="bubble out">{m.question}</p>
              </div>
              <div className="bubble-row in">
                <span className="avatar brand-avatar small" aria-hidden>
                  <Icon name="assistant" size={16} />
                </span>
                {m.answer ? (
                  <AnswerBubble
                    answer={m.answer}
                    animate={m.fresh === true}
                    onRevealed={() =>
                      setChat((c) => c.map((x) => (x.id === m.id ? { ...x, fresh: false } : x)))
                    }
                  />
                ) : m.error ? (
                  <div className="bubble in error">
                    <p>{m.error}</p>
                    <button
                      className="btn secondary small"
                      disabled={busy}
                      onClick={() => void ask(m.question)}
                    >
                      <Icon name="refresh" size={14} />
                      Try again
                    </button>
                  </div>
                ) : (
                  <div className="bubble in thinking">
                    <AiProgress compact title="Working on it" steps={THINKING} stepMs={1800} />
                  </div>
                )}
              </div>
            </Fragment>
          ))}
        </div>
        {chat.length > 0 && (
          <div className="suggestions">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                className="chip"
                disabled={busy}
                onClick={() => void ask(example)}
              >
                {example}
              </button>
            ))}
          </div>
        )}
        <form className="composer" onSubmit={submit}>
          <input
            type="text"
            aria-label="Question"
            placeholder="Ask about the credit policy…"
            maxLength={MAX_QUESTION}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          {question.length > MAX_QUESTION - 100 && (
            <span className="char-count">
              {question.length}/{MAX_QUESTION}
            </span>
          )}
          <button
            className="icon-btn filled"
            aria-label="Send"
            disabled={busy || question.trim().length < 3}
          >
            <Icon name="send" size={18} />
          </button>
        </form>
        <p className="composer-note">
          The assistant can be wrong. Check the cited clause before relying on an answer.
        </p>
      </section>
    </div>
  );
}

function AnswerBubble({
  answer,
  animate,
  onRevealed,
}: {
  answer: Answer;
  animate: boolean;
  onRevealed: () => void;
}) {
  const { shown, finished } = useTypewriter(answer.answer, animate, onRevealed);
  const [copied, setCopied] = useState(false);

  function copy() {
    const sources = answer.citations.map((c) => `${c.documentCode} ${c.clause}, p. ${c.page}`);
    const text = sources.length
      ? `${answer.answer}\n\nSources: ${sources.join('; ')}`
      : answer.answer;
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  if (answer.reason) {
    return (
      <div className="bubble in warn">
        <p>{shown}</p>
        {finished && (
          <div className="reveal">
            <p>
              {REFUSALS[answer.reason] ?? 'The answer could not be verified, so it was withheld.'}
            </p>
            <p>Please refer the question to a credit officer.</p>
            <span className="code small">{answer.reason}</span>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="bubble in">
      <p>
        {shown}
        {!finished && <span className="caret" aria-hidden />}
      </p>
      {finished && (
        <div className="citations reveal">
          <span className="citations-label">Sources</span>
          {answer.citations.map((c, i) => (
            <span key={c.chunkId} className="cite" style={{ animationDelay: `${i * 80}ms` }}>
              <Icon name="document" size={14} />
              {c.documentCode} · {c.clause} · p. {c.page}
            </span>
          ))}
          <button className="btn ghost small push-end" onClick={copy}>
            <Icon name={copied ? 'check' : 'document'} size={14} />
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}
    </div>
  );
}

function PolicyDocuments({ session }: { session: Session }) {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>();
  const [reports, setReports] = useState<IngestionReport[]>([]);
  const { busy, error, run } = useAction();

  useEffect(() => {
    void api<KnowledgeDocument[]>('documents', session).then(setDocuments);
  }, [session]);

  const ingest = () =>
    run(async () => {
      setReports(await api('documents/ingest', session, undefined, 'POST'));
      setDocuments(await api('documents', session));
    });

  const failed = reports.filter((r) => r.status === 'failed');

  return (
    <aside className="card doc-list">
      <div className="doc-list-head">
        <div>
          <h2>Policy library</h2>
          <span className="muted small">
            {documents ? `${documents.length} documents indexed` : 'Loading documents'}
          </span>
        </div>
        {session.role !== 'loan_officer' && (
          <button className="btn text small" onClick={() => void ingest()} disabled={busy}>
            {busy ? <span className="spinner" aria-hidden /> : <Icon name="refresh" size={18} />}
            Re-ingest
          </button>
        )}
      </div>
      {error && <p className="notice error">{error}</p>}
      {reports.length > 0 && (
        <p className={`notice ${failed.length ? 'error' : 'info'}`}>
          {reports.length - failed.length}/{reports.length} succeeded,{' '}
          {reports.filter((r) => r.status === 'unchanged').length} unchanged.
          {failed.map((r) => ` ${r.fileName}: ${r.error}.`)}
        </p>
      )}
      {!documents && (
        <div className="doc-rows">
          <Loading count={5}>
            <DocumentSkeleton />
          </Loading>
        </div>
      )}
      <ul>
        {documents?.map((d) => (
          <li key={d.code} className="doc-item">
            <span className="doc-icon" aria-hidden>
              <Icon name="document" size={16} />
            </span>
            <span className="doc-text">
              <strong>{d.fileName}</strong>
              <small>
                {d.code} · {d.effectiveFrom} → {d.effectiveTo ?? 'now'} · {d.chunkCount} chunks
              </small>
            </span>
            {d.effectiveTo && d.effectiveTo < today ? (
              <Badge tone="neutral">Superseded</Badge>
            ) : (
              <Badge tone="ok">In force</Badge>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
