export interface PageText {
  page: number;
  text: string;
}

export interface Chunk {
  clauseId: string;
  title: string;
  page: number;
  text: string;
}

// A clause heading: "CP-4.1 Title", "### PS-3. Title", "PM-2. Title", "### C-1".
// A table row such as "CP-3.1   Employment   ..." has a wide column gap after the ID,
// so it stays inside its section.
const HEADING = /^(?:#{1,6}\s+)?((?:CP|PM|PS)-\d+(?:\.\d+)?|C-\d+)\.?(?: (\S.*))?$/;

/** Splits by clause rather than by size, so each chunk is one citable rule. */
export function chunkByClause(pages: PageText[]): Chunk[] {
  const chunks: Chunk[] = [];
  let current: Chunk = { clauseId: 'HEADER', title: 'Document header', page: 1, text: '' };

  const close = () => {
    current.text = current.text.trim();
    if (current.text) chunks.push(current);
  };

  for (const { page, text } of pages) {
    for (const rawLine of text.replaceAll('**', '').split('\n')) {
      const line = rawLine.trimEnd();
      const heading = HEADING.exec(line);
      if (heading) {
        close();
        current = { clauseId: heading[1], title: heading[2] ?? '', page, text: line };
      } else {
        current.text += `\n${line}`;
      }
    }
  }
  close();
  return chunks;
}

/** The pricing table is small, so it is one chunk. */
export function chunkPricing(csv: string): Chunk[] {
  return [{ clauseId: 'RATES', title: 'Interest rate by tenor band', page: 1, text: csv.trim() }];
}
