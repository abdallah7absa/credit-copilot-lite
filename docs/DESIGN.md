# Design

## Architecture

```mermaid
flowchart TD
  UI[React UI / REST client] --> WEB[Web: controllers, JWT guard, error filter]
  WEB --> APP[Application: ingest, ask, assess, approve]
  APP --> DOMAIN[Domain: calculations, rules, editions, privacy, verification]
  APP --> LLM{{LlmProvider}}
  APP --> VEC{{VectorStore}}
  APP --> DB[(SQLite via Prisma)]
  LLM --> GEM[Gemini]
  LLM --> FAKE[Fake, for tests]
  VEC --> LANCE[(LanceDB)]
```

The domain imports only other domain files, `zod` and `decimal.js`; an ESLint rule enforces this.

## Storage: two separate stores

| Data | Where | Searchable |
|---|---|---|
| Policy documents and chunks | `Document`, `Chunk` tables and LanceDB | yes |
| Customer application packs | `Application` table | no, never embedded |

Ingestion reads only `corpus/policy`. The schema changes only through Prisma migrations.

## Chunking

One chunk per clause or section (`CP-4.1`, `PS-3`, `PM-2`, `C-1`). A clause is one complete rule
and gives an exact citation; fixed-size pieces could separate a rule from its number. The pricing
table is one chunk. Each chunk has its document, page and clause; the document has its effective
dates, read from its own header. A file fingerprint (content and embedding model) makes ingestion
safe to repeat.

## Selecting the policy edition

Code picks the newest policy whose dates include the application date (`selectPolicyEdition`). No
LLM is involved, and a date with no policy raises `PolicyEditionNotFound`. For questions, a full
date or a year mentioned in the question decides which editions and circulars are searched; with
neither, today's are.

## Limits come from the documents

Thresholds are read from the ingested clauses with explicit patterns, each keeping its citation.
Where the policy and a circular both set a limit, the stricter applies. If a limit cannot be read
the case is referred; there are no defaults in code. The cost: a reworded document needs a new
pattern.

## Keeping the LLM away from arithmetic

- All figures come from `calculations.ts` using `decimal.js`, rounding half-up.
- The memo prompt contains no figures. The model writes `{{placeholders}}` and code fills them; a
  memo containing its own digit is rejected.
- In questions, a number that is not in the cited passages or the question causes a refusal.

## The assessment pipeline

Load and validate → remove protected attributes → select edition → extract (LLM) and verify →
read the clauses → calculate and apply rules → draft memo (LLM) → save as pending. Any expected
failure produces **refer** with the reason. Retrieval in this pipeline is a lookup by clause ID in
the selected documents, not a similarity search, so the wrong clause cannot be picked.

## Trusting extracted values

1. The model's JSON must match a schema.
2. Each value must appear in its quote, the quote must mention the field, and the quote must be in
   the document.
3. The net income must equal the salary table row read by code.
4. Instruction-like text, or gross minus deductions not equal to net, marks the document as
   tampered and refers the case (PM-7).

Check 2 alone would accept APP-004's injected 200,000, because that text really is in the document.

## Protected attributes

The four form fields are dropped before validation, so no rule can receive them. Because names,
titles and pronouns reveal the same things, they are masked before LLM calls. The fairness test
changes only these and asserts that the prompts sent to the model and the whole result are
identical.

## Switching the LLM provider

1. Add `backend/src/infrastructure/llm/<name>-llm.ts` extending `LlmProvider` (`complete`, `embed`,
   `embeddingModel`).
2. Add one branch in `createLlm` in `backend/src/app.module.ts`, the composition root.
3. Allow the new value of `LLM_PROVIDER` and add its key in `backend/src/config.ts`.
4. Set `LLM_PROVIDER`, `LLM_MODEL` and `EMBEDDING_MODEL` in `.env`, run ingestion again and check
   `RELEVANCE_THRESHOLD`.

No domain or pipeline code changes.

## Sign-in

- Passwords are stored as scrypt hashes with a random salt and compared in constant time.
- An unknown username costs the same scrypt run as a wrong password, and both get the same
  message, so neither the answer nor its timing reveals which usernames exist.
- After 5 failed attempts in 15 minutes a username is locked for 15 minutes, even for the right
  password (HTTP 429). Each failure says how many attempts are left. Showing this reveals
  nothing, because every username, known or not, is counted the same way. Unknown usernames are counted the same way. The counter is in memory: a
  restart clears it, which is acceptable for one server. The trade-off is that someone can lock
  an officer out for 15 minutes on purpose; a bank would add per-network limits and an unlock
  by an administrator.
- Usernames may contain only letters, digits, dots, dashes and underscores, so a failed attempt
  can be logged without forging a log line. Passwords are never logged.
- Tokens are signed and verified with HS256 only and expire after 8 hours. The browser keeps
  the token in memory, not in storage that a script could read.
- Every response has `x-frame-options: DENY`, `referrer-policy: no-referrer` and
  `x-content-type-options: nosniff`; API responses also have `cache-control: no-store`.

## Choices where the brief was unclear

| Question | Choice |
|---|---|
| The brief's example output shows a maximum of 382,000 for APP-001 under CP-2025 | 382,000 is the result at 50%. At CP-2025's 45% it is 330,000, which the system reports. |
| Only two roles are required, but PM-2 has more and APP-001 exceeds the Credit Officer limit | A Senior Credit Officer role was added. |
| PS-7 requires a national ID copy that no pack contains | Not checked. |
| The product sheet (PS-2) says minimum income 8,000; CP-2025 says 10,000 | The credit policy's limit is applied: it is newer and stricter. |
| Age at maturity: at application plus tenor, or on the last installment date | Age at application plus tenor, as in the brief. |
| CP-4.4 assesses affordability only after eligibility | Skipped when a rule fails; computed for referrals so a senior officer has the figures. |
| How applications enter | Upload of the pack PDF, or the seed command for the five provided. |

## Left out on purpose

- Hybrid search, re-ranking, agents, streaming, a second product and offer letters.
- The Head of Consumer Credit role: no pack needs it.
- Refresh tokens.
- Self-registration: the three accounts are seeded. In a bank, roles are given by an administrator;
  letting users pick a role would bypass the authority limits and the four-eyes rule.
- OCR and Arabic.

## With more time

- Calibrate the relevance threshold on a larger question set.
- Let an officer review and approve the extracted policy limits as data.
- An audit table of every decision change, and a sign-in lock kept in the database.
- Browser tests for the UI.
