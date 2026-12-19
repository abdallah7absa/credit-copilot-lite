import { LlmProvider, type Completion, type CompletionRequest } from '../../application/ports.js';
import { InvalidLLMOutput, LlmUnavailable } from '../../domain/errors.js';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const EMBEDDING_DIMENSIONS = 768;
const BATCH_SIZE = 100;
const RETRY_DELAYS_MS = [2_000, 8_000, 20_000];
/** One call, retries included, never takes longer than this, so the officer is not left waiting. */
const DEADLINE_MS = 90_000;

export class GeminiLlm extends LlmProvider {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    readonly embeddingModel: string,
  ) {
    super();
  }

  async complete({ system, user }: CompletionRequest): Promise<Completion> {
    const body = await this.post(`${this.model}:generateContent`, {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' },
    });
    // A safety block or a cut-off reply is not an outage: the output simply cannot be used.
    const blocked = body.promptFeedback?.blockReason;
    if (blocked) throw new InvalidLLMOutput(`The model declined the request (${blocked})`);
    const finish = body.candidates?.[0]?.finishReason;
    if (finish && !['STOP', 'FINISH_REASON_UNSPECIFIED'].includes(finish)) {
      throw new InvalidLLMOutput(`The model stopped early (${finish})`);
    }
    const parts: { text?: string; thought?: boolean }[] =
      body.candidates?.[0]?.content?.parts ?? [];
    const text = parts
      .filter((part) => !part.thought && typeof part.text === 'string')
      .map((part) => part.text)
      .join('');
    if (!text) throw new InvalidLLMOutput('The model returned no text');
    return { text, tokens: body.usageMetadata?.totalTokenCount ?? 0 };
  }

  async embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]> {
    const taskType = kind === 'document' ? 'RETRIEVAL_DOCUMENT' : 'RETRIEVAL_QUERY';
    const vectors: number[][] = [];
    for (let start = 0; start < texts.length; start += BATCH_SIZE) {
      const body = await this.post(`${this.embeddingModel}:batchEmbedContents`, {
        requests: texts.slice(start, start + BATCH_SIZE).map((text) => ({
          model: `models/${this.embeddingModel}`,
          content: { parts: [{ text }] },
          taskType,
          outputDimensionality: EMBEDDING_DIMENSIONS,
        })),
      });
      const batch: number[][] = (body.embeddings ?? []).map((e: { values: number[] }) => e.values);
      const size = Math.min(BATCH_SIZE, texts.length - start);
      if (batch.length !== size || batch.some((v) => v?.length !== EMBEDDING_DIMENSIONS)) {
        throw new LlmUnavailable('Gemini returned incomplete embeddings');
      }
      vectors.push(...batch);
    }
    return vectors;
  }

  /** Retries rate limits and server errors, which are common on the free tier. */
  // The response shape differs per endpoint; each caller checks what it reads.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async post(path: string, payload: unknown): Promise<any> {
    const deadline = Date.now() + DEADLINE_MS;
    for (let attempt = 0; ; attempt++) {
      let failure: string;
      let retryable = true;
      let wait = RETRY_DELAYS_MS[attempt] ?? 0;
      try {
        const response = await fetch(`${BASE_URL}/${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(Math.max(1_000, Math.min(45_000, deadline - Date.now()))),
        });
        if (response.ok) {
          try {
            return await response.json();
          } catch {
            throw new InvalidLLMOutput('Gemini sent a reply that is not JSON');
          }
        }
        failure = `Gemini answered ${response.status} for ${path}`;
        // 400, 401 and 403 mean a wrong key or request: retrying cannot help.
        retryable = response.status === 429 || response.status >= 500;
        const retryAfter = Number(response.headers.get('retry-after'));
        if (retryAfter > 0) wait = retryAfter * 1000;
      } catch (error) {
        if (error instanceof InvalidLLMOutput) throw error;
        failure = `Could not reach Gemini: ${(error as Error).message}`;
      }
      const outOfTime = Date.now() + wait >= deadline;
      if (!retryable || attempt >= RETRY_DELAYS_MS.length || outOfTime) {
        throw new LlmUnavailable(`${failure}. The AI service is unavailable; try again shortly.`);
      }
      await new Promise((done) => setTimeout(done, wait));
    }
  }
}
