import { z } from 'zod';
import { InvalidLLMOutput } from '../domain/errors.js';
import { documentsInScope, unsupportedNumbers } from '../domain/question.js';
import { maskPersonalData } from '../domain/privacy.js';
import type { KnowledgeService } from './knowledge.service.js';
import { parseLlmJson } from './llm-json.js';
import type { LlmProvider, VectorStore } from './ports.js';
import type { Prompts } from './prompts.js';

export const NOT_ENOUGH_INFORMATION =
  'The documents do not contain enough information to answer this question.';

export type RefusalReason =
  'no_chunk_above_threshold' | 'not_in_passages' | 'unsupported_number' | 'invalid_llm_output';

export interface Answer {
  answer: string;
  citations: { chunkId: string; documentCode: string; clause: string; page: number }[];
  reason?: RefusalReason;
  retrieved: { chunkId: string; score: number }[];
  tokens: number;
}

// Bounded, so a runaway reply is refused instead of shown.
const answerSchema = z.object({
  answerable: z.boolean(),
  answer: z.string().max(3000),
  citations: z.array(z.string()).max(20),
});

export class AskService {
  constructor(
    private readonly knowledge: KnowledgeService,
    private readonly llm: LlmProvider,
    private readonly vectors: VectorStore,
    private readonly prompts: Prompts,
    private readonly settings: { topK: number; threshold: number },
  ) {}

  async ask(question: string, today = new Date().toISOString().slice(0, 10)): Promise<Answer> {
    // A question can contain an ID or phone number; mask it before it leaves the system.
    const safeQuestion = maskPersonalData(question, '');
    const documents = documentsInScope(await this.knowledge.documents(), question, today);

    const [vector] = await this.llm.embed([safeQuestion], 'query');
    const retrieved = await this.vectors.search(
      vector,
      this.settings.topK,
      documents.map((d) => d.code),
    );
    const refuse = (reason: RefusalReason, tokens = 0): Answer => ({
      answer: NOT_ENOUGH_INFORMATION,
      citations: [],
      reason,
      retrieved,
      tokens,
    });

    // First guard: nothing relevant was found, so the model is not even asked.
    const relevant = retrieved.filter((hit) => hit.score >= this.settings.threshold);
    if (relevant.length === 0) return refuse('no_chunk_above_threshold');

    const chunks = await this.knowledge.chunksById(relevant.map((hit) => hit.chunkId));
    const passages = chunks.map((c) => {
      const to = c.document.effectiveTo ?? 'now';
      const period = `in force ${c.document.effectiveFrom} to ${to}`;
      return `<passage id="${c.id}">\n${c.documentCode} (${period})\n${c.text}\n</passage>`;
    });

    const completion = await this.llm.complete({
      task: 'answer',
      system: this.prompts.answer,
      user: `${passages.join('\n\n')}\n\n<question>${safeQuestion}</question>`,
    });

    let output;
    try {
      output = parseLlmJson(completion.text, answerSchema);
    } catch (error) {
      if (!(error instanceof InvalidLLMOutput)) throw error;
      return refuse('invalid_llm_output', completion.tokens);
    }

    // Second guard: the model must cite passages it was actually given.
    const cited = chunks.filter((c) => output.citations.includes(c.id));
    if (!output.answerable || cited.length === 0 || output.answer.trim() === '') {
      return refuse('not_in_passages', completion.tokens);
    }
    // Third guard: every number must come from the cited passages or the question.
    if (unsupportedNumbers(output.answer, [...passages, question]).length > 0) {
      return refuse('unsupported_number', completion.tokens);
    }

    return {
      answer: output.answer,
      citations: cited.map((c) => ({
        chunkId: c.id,
        documentCode: c.documentCode,
        clause: c.clauseId,
        page: c.page,
      })),
      retrieved,
      tokens: completion.tokens,
    };
  }
}
