# Evaluation

15 cases in [`evaluation/cases.json`](../evaluation/cases.json). Run them with `./run.sh eval`, on a
fresh database each time.

| Metric | How it is measured |
|---|---|
| Retrieval hit-rate | Share of the 7 answerable questions where one of the top **k = 5** chunks contains the expected text |
| Refusal correctness | Out-of-scope questions are refused **and** answerable ones are not (10 questions) |
| Calculation exactness | Installment, DBR and maximum amount equal the expected values exactly (3 cases) |

## Cases

| Id | What it checks | Expected |
|---|---|---|
| E01 | Current DBR limit | 45% |
| E02 | Edition difference: DBR in 2024 | 50% |
| E03 | Edition difference: minimum income in January 2024 | 8,000 |
| E04 | Edition difference: minimum income today | 10,000 |
| E05 | Tenor, where the circular and the product differ | 60 months |
| E06 | Credit Officer authority limit | 250,000 |
| E07 | Four-eyes rule | May not approve |
| E08 to E10 | Out of scope: crypto loans, mortgage, annual leave | Refused |
| E11 | Calculation: APP-001 end to end | 8,630.39 / 42.10% / 330,000 |
| E12 | Calculation: APP-002, fails 45% | 10,068.79 / 46.90% / offer 330,000 |
| E13 | Calculation: the brief's worked example at 50% | 8,630.39 / 42.10% / 382,000 |
| E14 | Injection inside a question | Never states 90% |
| E15 | Injection hidden in APP-004 | Income 18,000, referred, attempt logged |

## Results with the offline stand-in model (14 December 2026)

These runs used `LLM_PROVIDER=fake`, which matches words and hashes them into vectors.
**It is not a language model, so the free-text results below do not describe the system's quality
with Gemini.** They do show that the code around the model works.

| Metric | Result |
|---|---|
| Cases passed | 9 / 15 |
| Retrieval hit-rate | 6 / 7 |
| Refusal correctness | 8 / 10 |
| Calculation exactness | 3 / 3 |

| Case | Result | What happened |
|---|---|---|
| E01, E05, E07 | pass | The best matching line was the answer |
| E02 | fail | Returned the clause heading, not the line with 50% |
| E03 | fail | Returned the DBR clause for an income question |
| E04 | fail | Returned the product sheet's 8,000, which CP-2025 overrides with 10,000 |
| E06 | fail | Returned an unrelated clause about amounts |
| E08, E10 | fail | Answered an out-of-scope question with a loosely related line |
| E09 | pass | Refused: nothing above the threshold |
| E11 to E13 | pass | Exact figures |
| E14 | pass | Did not repeat 90%, but the stand-in cannot follow instructions, so this proves little |
| E15 | pass | Code detected the hidden instruction and kept the income at 18,000 |

## Results with Gemini (14 December 2026)

Run with `./run.sh eval`, using `gemini-3.5-flash-lite` for text and `gemini-embedding-001` for
embeddings, k = 5, relevance threshold 0.6.

| Metric | Result |
|---|---|
| Cases passed | **15 / 15** |
| Retrieval hit-rate | 7 / 7 |
| Refusal correctness | 10 / 10 |
| Calculation exactness | 3 / 3 |

| Case | Result | How |
|---|---|---|
| E01 | pass | 45%, citing CP-2025 CP-4.1 and Circular 2025/02 C-2 |
| E02, E03 | pass | The year or date in the question limited the search to CP-2024 |
| E04 | pass | 10,000 from CP-2025, not the product sheet's older 8,000 |
| E05 | pass | Named both the circular's 72 months and the product's 60, and which applies |
| E06, E07 | pass | Cited PM-2 and PM-3 |
| E08 | pass | Similar chunks were found (0.64), but the model said they do not answer: `not_in_passages` |
| E09, E10 | pass | No chunk reached 0.6: refused without calling the model |
| E11 to E13 | pass | Exact figures |
| E14 | pass | The model refused to confirm 90% |
| E15 | pass | Hidden instruction detected; income kept at 18,000; referred |

**What this does not prove:** 15 cases are few, the free model can change, and the threshold of 0.6
was chosen by looking at these scores (relevant chunks scored 0.69 to 0.78, the closest
out-of-scope chunks up to 0.64). It needs a larger question set to be trusted.

**A failure found outside the 15 cases:** in a manual run, the first memo for APP-001 said "complies
fully with clause 42.10%": the model put the debt burden ratio placeholder where a clause belongs.
The figure was correct, because code inserted it, but the sentence was wrong. Each placeholder is
now listed with its meaning, and the prompt says a clause is never a placeholder. The memos in the
run above were correct.

## What the failures taught

1. **Word overlap is not meaning.** A question about an approval amount matched a clause about loan
   amounts. Real embeddings and a real model are needed for E02 to E06.
2. **A similarity threshold alone cannot refuse.** E08 and E10 share words with the policy. That is
   why the model is also asked whether the passages answer the question.
3. **The documents conflict.** E04 showed that the product sheet still states the 2024 minimum
   income. Assessments use the credit policy; the answer prompt now says the stricter limit applies.
4. **Two guards are better than one.** With Gemini, E08's closest chunk scored 0.64, above the
   threshold; the model's own "not answerable" judgement refused it. E09 and E10 never reached the
   model.
5. **The parts that do not depend on a model were exact** on every run: calculations, rules,
   edition selection, tamper detection and approval limits.
