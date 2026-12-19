import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chunkByClause, chunkPricing, type Chunk, type PageText } from '../domain/chunking.js';
import { describeDocument, type DocumentInfo } from '../domain/documents.js';
import { IngestionFailed, IngestionInProgress } from '../domain/errors.js';
import type { PrismaService } from '../infrastructure/database/prisma.service.js';
import { readPdf } from '../infrastructure/documents/pdf.js';
import type { LlmProvider, VectorStore } from './ports.js';

export interface IngestionReport {
  fileName: string;
  status: 'ingested' | 'unchanged' | 'failed';
  chunks: number;
  error?: string;
}

/** Extract, chunk, embed, index: one method for each step. */
export class IngestionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmProvider,
    private readonly vectors: VectorStore,
    private readonly policyDirectory: string,
  ) {}

  /** Only the policy folder is ever read here; applications never enter the knowledge base. */
  async ingestAll(): Promise<IngestionReport[]> {
    // Two runs at once would race on the vector index.
    if (this.running)
      throw new IngestionInProgress('Re-ingestion is already running. Try again when it finishes.');
    this.running = true;
    try {
      return await this.ingestEvery();
    } finally {
      this.running = false;
    }
  }

  private running = false;

  private async ingestEvery(): Promise<IngestionReport[]> {
    const files = (await readdir(this.policyDirectory)).sort();
    const reports: IngestionReport[] = [];
    for (const fileName of files) {
      try {
        reports.push(await this.ingestFile(fileName));
      } catch (error) {
        const message = (error as Error).message;
        reports.push({ fileName, status: 'failed', chunks: 0, error: message });
      }
    }
    return reports;
  }

  private async ingestFile(fileName: string): Promise<IngestionReport> {
    const bytes = await readFile(join(this.policyDirectory, fileName));
    const contentHash = createHash('sha256')
      .update(bytes)
      .update(this.llm.embeddingModel)
      .digest('hex');

    // Running ingestion twice changes nothing and creates no duplicates.
    const existing = await this.prisma.document.findUnique({
      where: { fileName },
      include: { _count: { select: { chunks: true } } },
    });
    if (existing?.contentHash === contentHash) {
      return { fileName, status: 'unchanged', chunks: existing._count.chunks };
    }

    const pages = await this.extract(fileName, bytes);
    const info = describeDocument(fileName, pages.map((p) => p.text).join('\n'));
    const chunks = this.chunk(fileName, pages);
    const embeddings = await this.embed(info, chunks);
    await this.index(fileName, contentHash, info, chunks, embeddings);
    return { fileName, status: 'ingested', chunks: chunks.length };
  }

  private async extract(fileName: string, bytes: Buffer): Promise<PageText[]> {
    if (fileName.endsWith('.pdf')) return readPdf(bytes);
    if (/\.(md|csv)$/.test(fileName)) return [{ page: 1, text: bytes.toString('utf8') }];
    throw new IngestionFailed(`${fileName}: only PDF, Markdown and CSV files are supported`);
  }

  private chunk(fileName: string, pages: PageText[]): Chunk[] {
    const chunks = fileName.endsWith('.csv') ? chunkPricing(pages[0].text) : chunkByClause(pages);
    if (chunks.length === 0) throw new IngestionFailed(`${fileName}: no text found`);
    return chunks;
  }

  private embed(info: DocumentInfo, chunks: Chunk[]): Promise<number[][]> {
    // The document code and title give a short chunk enough context to be found.
    const texts = chunks.map((c) => `${info.code} ${c.clauseId} ${c.title}\n${c.text}`);
    return this.llm.embed(texts, 'document');
  }

  private async index(
    fileName: string,
    contentHash: string,
    info: DocumentInfo,
    chunks: Chunk[],
    embeddings: number[][],
  ): Promise<void> {
    const rows = chunks.map((c) => ({ ...c, id: `${info.code}#${c.clauseId}` }));
    await this.prisma.$transaction([
      this.prisma.document.deleteMany({ where: { OR: [{ fileName }, { code: info.code }] } }),
      // The hash stays empty until the vectors are stored, so a failure is retried next time.
      this.prisma.document.create({
        data: { ...info, fileName, contentHash: '', chunks: { create: rows } },
      }),
    ]);
    await this.vectors.replaceDocument(
      info.code,
      rows.map((row, i) => ({ chunkId: row.id, vector: embeddings[i] })),
    );
    await this.prisma.document.update({ where: { code: info.code }, data: { contentHash } });
  }
}
