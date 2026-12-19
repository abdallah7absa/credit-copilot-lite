import { connect, type Connection, type Table } from '@lancedb/lancedb';
import { VectorStore, type VectorHit, type VectorRecord } from '../../application/ports.js';
import { KnowledgeIndexMismatch } from '../../domain/errors.js';

const TABLE = 'chunks';
const quote = (text: string) => `'${text.replaceAll("'", "''")}'`;

/** LanceDB: an embedded vector database, so there is no extra server to run. */
export class LanceVectorStore extends VectorStore {
  private connection?: Promise<Connection>;

  constructor(private readonly directory: string) {
    super();
  }

  async replaceDocument(documentCode: string, records: VectorRecord[]): Promise<void> {
    const rows = records.map((r) => ({ ...r, documentcode: documentCode }));
    const db = await this.open();
    let table = await this.table();

    // A different embedding model has a different vector size: start the table again.
    if (table && (await this.dimensions(table)) !== records[0]?.vector.length) {
      await db.dropTable(TABLE);
      table = undefined;
    }
    if (!table) {
      await db.createTable(TABLE, rows);
      return;
    }
    await table.delete(`documentcode = ${quote(documentCode)}`);
    await table.add(rows);
  }

  async search(vector: number[], limit: number, documentCodes: string[]): Promise<VectorHit[]> {
    const table = await this.table();
    if (!table || documentCodes.length === 0) return [];
    // Vectors from another embedding model cannot be compared; say so instead of crashing.
    const stored = await this.dimensions(table);
    if (stored !== vector.length) {
      throw new KnowledgeIndexMismatch(
        `The policy index was built with a different embedding model (${stored} vs ${vector.length} dimensions). An officer must re-ingest the documents.`,
      );
    }
    const rows = await table
      .vectorSearch(vector)
      .distanceType('cosine')
      .where(`documentcode IN (${documentCodes.map(quote).join(', ')})`)
      .limit(limit)
      .toArray();
    return rows.map((row) => ({ chunkId: String(row.chunkId), score: 1 - Number(row._distance) }));
  }

  private open(): Promise<Connection> {
    return (this.connection ??= connect(this.directory));
  }

  private async table(): Promise<Table | undefined> {
    const db = await this.open();
    return (await db.tableNames()).includes(TABLE) ? db.openTable(TABLE) : undefined;
  }

  private async dimensions(table: Table): Promise<number> {
    const schema = await table.schema();
    const field = schema.fields.find((f) => f.name === 'vector');
    return (field?.type as unknown as { listSize: number }).listSize;
  }
}
