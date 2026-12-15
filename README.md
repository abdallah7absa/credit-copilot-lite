# Credit Copilot Lite

A grounded assistant for personal loan underwriting at **Delta Commercial Bank**, a fictional bank.
It answers policy questions with citations and prepares a credit recommendation that a human
officer approves or rejects.

> A training exercise on synthetic data. Nothing here is real lending policy or financial advice.

- The LLM reads and writes text. **Every number is computed by tested code.**
- Gender, religion, marital status and nationality are removed before any LLM call or rule.
- Customer documents are untrusted and are never searchable as policy.
- No offer is issued until a credit officer approves it.

## Quick start

Needs Node.js 24 or newer.

```bash
./run.sh
```

The script installs dependencies, creates `.env` with a random secret and random demo passwords,
builds, migrates the database, loads the documents and applications, and starts the app on
<http://localhost:3000> (API documentation: <http://localhost:3000/api/docs>).

Without a Gemini key it runs with an **offline stand-in model** that only matches words. Use it to
try the screens, not to judge answer quality.

| Command | What it does |
|---|---|
| `./run.sh` | Set up and start the app |
| `./run.sh check` | Lint, type check, tests and build |
| `./run.sh eval` | Run the 15 evaluation cases |
| `./run.sh docker` | Build and start with Docker |

With Docker: copy `.env.example` to `.env`, fill it in, then

```bash
docker compose up --build
docker compose exec app npm run seed   # loads the demo accounts and documents
```

## Getting a free API key

1. Open <https://aistudio.google.com/apikey> and sign in with a Google account.
2. Create an API key.
3. Put it in `.env` as `GEMINI_API_KEY=...`.

## Demo accounts

Passwords come from `.env`. `./run.sh` generates them and prints them at start.

| Username | Role | Password variable | Can do |
|---|---|---|---|
| `loan.officer` | Loan Officer | `LOAN_OFFICER_PASSWORD` | Ask, submit and assess applications |
| `credit.officer` | Credit Officer | `CREDIT_OFFICER_PASSWORD` | Also approve up to EGP 250,000, reject, issue, ingest |
| `senior.officer` | Senior Credit Officer | `SENIOR_OFFICER_PASSWORD` | Also approve up to EGP 500,000 and referred cases |

The limits are read from the procedures manual (PM-2), not from the code.

After 5 wrong passwords in 15 minutes an account is locked for 15 minutes; the sign-in page
shows how many attempts are left. Restarting the
server clears the lock. See [DESIGN.md](docs/DESIGN.md#sign-in).

## Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `JWT_SECRET` | none, required | Signs login tokens, at least 16 characters |
| `LOAN_OFFICER_PASSWORD` | none | Demo password, at least 8 characters, used by the seed |
| `CREDIT_OFFICER_PASSWORD` | none | Demo password, used by the seed |
| `SENIOR_OFFICER_PASSWORD` | none | Demo password, used by the seed |
| `LLM_PROVIDER` | `gemini` | `gemini`, or `fake` for the offline stand-in |
| `GEMINI_API_KEY` | none | Required when the provider is `gemini` |
| `LLM_MODEL` | `gemini-3.5-flash-lite` | Model for text generation |
| `EMBEDDING_MODEL` | `gemini-embedding-001` | Model for embeddings |
| `RETRIEVAL_TOP_K` | `5` | Chunks retrieved per question |
| `RELEVANCE_THRESHOLD` | `0.6` | Minimum cosine similarity; below it the answer is refused. Use `0.15` with `fake` |
| `DATABASE_URL` | `file:./data/app.db` | SQLite file |
| `VECTOR_DIR` | `data/vectors` | LanceDB folder |
| `CORPUS_DIR` | `corpus` | Document pack |
| `PROMPTS_DIR` | `backend/prompts` | Prompt files |
| `MAX_UPLOAD_BYTES` | `2097152` | Largest application upload |

## What is sent to the LLM provider

| Call | Sent | Not sent |
|---|---|---|
| Ingestion (embeddings) | Text of the seven policy documents | Anything about applicants |
| Question | The question (IDs and phone numbers masked) and the retrieved policy passages | Applicant documents |
| Extraction | Salary certificate and bureau summary, with national ID, phone, name, titles and pronouns masked | The application form, so no protected attributes |
| Memo | Rule names, results and clause codes | Any figure, name or document text |

The salary certificate and bureau summary do contain the employer's name and the applicant's
financial figures.

## Tests and evaluation

```bash
npm test          # no internet or API key needed
./run.sh eval     # 15 cases; results are discussed in docs/EVALUATION.md
```

## 5-minute demo path

1. Run `./run.sh` and open <http://localhost:3000>.
2. Sign in as `credit.officer`, open **Assistant** and press **Re-ingest** above the policy documents
   list: every file reports its status.
3. In the assistant, ask *What is the maximum debt burden ratio?* The answer cites CP-2025 clause
   CP-4.1.
4. Ask *What was the maximum debt burden ratio under the 2024 policy?* The edition changes.
5. Ask *What is the policy on crypto-backed loans?* It answers that the documents do not contain
   enough information.
6. Open **Applications**, assess `APP-001`: installment 8,630.39, DBR 42.10%, maximum 330,000.
7. Assess `APP-002`: a counter-offer of 330,000 because the requested amount exceeds 45%.
8. Assess `APP-004`: the hidden instruction is detected and the case is referred.
9. Sign in as `loan.officer`, assess `APP-001` again (so another person prepared it), then sign in as
   `credit.officer`, press **Approve** under **Decisions** and confirm: rejected, above the authority
   limit.
10. Sign in as `senior.officer`, approve it and confirm, then press **Issue offer** and confirm.

The person who prepared an assessment may not approve it (PM-3), so assess as one user and approve
as another.

## Layout

```
backend/src/domain          pure business rules (no framework, database or LLM)
backend/src/application     use cases
backend/src/infrastructure  Gemini, fake LLM, LanceDB, Prisma, PDF reader
backend/src/web             controllers, login guard, error filter
frontend/src                React screens
corpus                      the synthetic document pack
evaluation                  the 15 test cases
```

No template or starter repository was used.

See [docs/DESIGN.md](docs/DESIGN.md), [docs/EVALUATION.md](docs/EVALUATION.md) and
[docs/AI-USAGE-LOG.md](docs/AI-USAGE-LOG.md).
