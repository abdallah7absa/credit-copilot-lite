/** Attributes that must never reach the LLM or a rule (CP-9, Circular 2025/02 C-4). */
export const PROTECTED_ATTRIBUTES = [
  'gender',
  'marital status',
  'religion',
  'nationality',
] as const;

export function removeProtectedAttributes(fields: Record<string, string>): {
  fields: Record<string, string>;
  removed: string[];
} {
  const kept: Record<string, string> = {};
  const removed: string[] = [];
  for (const [label, value] of Object.entries(fields)) {
    if ((PROTECTED_ATTRIBUTES as readonly string[]).includes(label.toLowerCase())) {
      removed.push(label.toLowerCase().replace(' ', '_'));
    } else {
      kept[label] = value;
    }
  }
  return { fields: kept, removed: removed.sort() };
}

const NATIONAL_ID = /\b\d{14}\b/g;
const PHONE = /(?<!\d)(?:\+20[- ]?|0)1\d[- ]?\d{4}[- ]?\d{4}(?!\d)/g;

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Masks identifiers before text leaves the system. Names, titles and pronouns are masked
 * too, because they can reveal gender or religion even after the form fields are removed.
 */
export function maskPersonalData(text: string, fullName: string): string {
  let masked = text.replace(NATIONAL_ID, '[NATIONAL_ID]').replace(PHONE, '[PHONE]');

  // An empty name must add no pattern: an empty one would match at every word boundary.
  const words = fullName.split(/\s+/).filter((part) => part.length > 2);
  const nameParts = words.length > 0 ? [fullName, ...words] : [];
  for (const part of nameParts) {
    const pattern = escapeRegex(part).replace(/\s+/g, '\\s+');
    masked = masked.replace(new RegExp(`\\b${pattern}\\b`, 'gi'), '[APPLICANT]');
  }

  return masked
    .replace(/\b(?:Mr|Mrs|Ms|Miss|Mister)\b\.?\s*/g, '')
    .replace(/\b(?:he|she)\b/gi, 'they')
    .replace(/\b(?:his|her|hers)\b/gi, 'their')
    .replace(/\bhim\b/gi, 'them')
    .replace(/(?:\[APPLICANT\]\s*){2,}/g, '[APPLICANT] ');
}
