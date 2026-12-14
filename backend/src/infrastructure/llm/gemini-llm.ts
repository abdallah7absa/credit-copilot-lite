import { LlmProvider, type Completion, type CompletionRequest } from '../../application/ports.js';
import { LlmUnavailable } from '../../domain/errors.js';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const EMBEDDING_DIMENSIONS = 768;
const BATCH_SIZE = 100;
const RETRY_DELAYS_MS = [2_000, 8_000, 30_000];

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
    const parts: { text?: string; thought?: boolean }[] =
      body.candidates?.[0]?.content?.parts ?? [];
    const text = parts
      .filter((part) => !part.thought && typeof part.text === 'string')
      .map((part) => part.text)
      .join('');
    if (!text) throw new LlmUnavailable('Gemini returned no text');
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
      vectors.push(...body.embeddings.map((e: { values: number[] }) => e.values));
    }
    return vectors;
  }

  /** Retries rate limits and server errors, which are common on the free tier. */
  // The response shape differs per endpoint; each caller checks what it reads.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async post(path: string, payload: unknown): Promise<any> {
    for (let attempt = 0; ; attempt++) {
      let failure: string;
      let retryable = true;
      try {
        const response = await fetch(`${BASE_URL}/${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(60_000),
        });
        if (response.ok) return await response.json();
        failure = `Gemini answered ${response.status} for ${path}`;
        retryable = response.status === 429 || response.status >= 500;
      } catch (error) {
        failure = `Could not reach Gemini: ${(error as Error).message}`;
      }
      if (!retryable || attempt >= RETRY_DELAYS_MS.length) throw new LlmUnavailable(failure);
      await new Promise((done) => setTimeout(done, RETRY_DELAYS_MS[attempt]));
    }
  }
}
