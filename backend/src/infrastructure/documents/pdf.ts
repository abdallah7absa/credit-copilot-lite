import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PageText } from '../../domain/chunking.js';

interface Item {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

/**
 * Rebuilds lines from positioned text: items at the same height form a line, left to right.
 * A wide horizontal gap (a table column) becomes three spaces.
 */
function toLines(items: Item[]): string {
  const lines: { y: number; items: Item[] }[] = [];
  for (const item of items.filter((i) => i.str.trim())) {
    const y = item.transform[5];
    const line = lines.find((l) => Math.abs(l.y - y) < 3);
    if (line) line.items.push(item);
    else lines.push({ y, items: [item] });
  }

  return lines
    .sort((a, b) => b.y - a.y)
    .map(({ items: row }) => {
      let text = '';
      let end: number | null = null;
      for (const item of row.sort((a, b) => a.transform[4] - b.transform[4])) {
        const gap = end === null ? 0 : item.transform[4] - end;
        if (end !== null) text += gap > item.height ? '   ' : gap > 1 ? ' ' : '';
        text += item.str;
        end = item.transform[4] + item.width;
      }
      return text.trimEnd();
    })
    .join('\n');
}

export async function readPdf(bytes: Uint8Array): Promise<PageText[]> {
  const pdf = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  try {
    const pages: PageText[] = [];
    for (let page = 1; page <= pdf.numPages; page++) {
      const content = await (await pdf.getPage(page)).getTextContent();
      pages.push({ page, text: toLines(content.items as Item[]) });
    }
    return pages;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
