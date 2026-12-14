import type { DocumentInfo, DocumentType } from '../domain/documents.js';
import type { PolicyChunk } from '../domain/types.js';
import type { PrismaService } from '../infrastructure/database/prisma.service.js';

export interface StoredDocument extends DocumentInfo {
  fileName: string;
}

/** Read access to the trusted knowledge base. */
export class KnowledgeService {
  constructor(private readonly prisma: PrismaService) {}

  async documents(): Promise<(StoredDocument & { chunkCount: number })[]> {
    const rows = await this.prisma.document.findMany({
      orderBy: { code: 'asc' },
      include: { _count: { select: { chunks: true } } },
    });
    return rows.map((row) => ({
      code: row.code,
      fileName: row.fileName,
      type: row.type as DocumentType,
      effectiveFrom: row.effectiveFrom,
      effectiveTo: row.effectiveTo,
      chunkCount: row._count.chunks,
    }));
  }

  chunksOf(documentCode: string): Promise<PolicyChunk[]> {
    return this.prisma.chunk.findMany({ where: { documentCode } });
  }

  chunksById(ids: string[]) {
    return this.prisma.chunk.findMany({ where: { id: { in: ids } }, include: { document: true } });
  }
}
