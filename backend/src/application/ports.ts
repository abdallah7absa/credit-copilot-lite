// The only things the application layer knows about the LLM and the vector store.
// Changing provider means writing one new class and selecting it in configuration.

export interface CompletionRequest {
  task: 'extract' | 'memo' | 'answer';
  system: string;
  user: string;
}

export interface Completion {
  text: string;
  tokens: number;
}

export abstract class LlmProvider {
  /** Part of each document's fingerprint: a new model means the vectors must be rebuilt. */
  abstract readonly embeddingModel: string;
  abstract complete(request: CompletionRequest): Promise<Completion>;
  abstract embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]>;
}

export interface VectorRecord {
  chunkId: string;
  vector: number[];
}

export interface VectorHit {
  chunkId: string;
  /** Cosine similarity: 1 is identical. */
  score: number;
}

export abstract class VectorStore {
  abstract replaceDocument(documentCode: string, records: VectorRecord[]): Promise<void>;
  abstract search(vector: number[], limit: number, documentCodes: string[]): Promise<VectorHit[]>;
}
