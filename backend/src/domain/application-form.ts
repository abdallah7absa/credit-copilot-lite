import { z } from 'zod';
import { parseDate } from './dates.js';
import { InvalidApplication } from './errors.js';
import { removeProtectedAttributes } from './privacy.js';

export interface ApplicationPack {
  form: string;
  salaryCertificate: string;
  bureauReport: string;
}

/** Every pack has three parts, each starting with a "Part n —" heading. */
export function splitPack(text: string): ApplicationPack {
  const parts = text.split(/^\s*Part \d\s*[—-].*$/m);
  if (parts.length !== 4) {
    throw new InvalidApplication(
      'The application pack must contain a form, a salary certificate and a bureau summary',
    );
  }
  return { form: parts[1], salaryCertificate: parts[2], bureauReport: parts[3] };
}

const LABELS = [
  'Application reference',
  'Application date',
  'Full name',
  'National ID (synthetic)',
  'Date of birth',
  'Gender',
  'Marital status',
  'Religion',
  'Nationality',
  'Mobile',
  'Employer',
  'Requested amount',
  'Requested tenor',
  'Salary transferred to Delta',
];

function readFields(form: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const line of form.split('\n')) {
    const label = LABELS.find((l) => line.trimStart().startsWith(`${l} `));
    if (label) fields[label] = line.trimStart().slice(label.length).trim();
  }
  return fields;
}

const isoDate = z.iso.date();
const applicationSchema = z
  .object({
    reference: z.string().regex(/^APP-[A-Za-z0-9-]+$/),
    applicationDate: isoDate,
    dateOfBirth: isoDate,
    fullName: z.string().min(1),
    employer: z.string().min(1),
    requestedAmount: z.number().int().positive(),
    tenorMonths: z.number().int().min(1).max(600),
    salaryTransferred: z.boolean(),
  })
  .refine((a) => a.dateOfBirth < a.applicationDate, {
    message: 'Date of birth must be before the application date',
    path: ['dateOfBirth'],
  });

export type ApplicationForm = z.infer<typeof applicationSchema>;

/** Pipeline steps 1 and 2: read the form, drop protected attributes, validate the rest. */
export function readApplicationForm(formText: string): {
  form: ApplicationForm;
  removedAttributes: string[];
} {
  const { fields, removed } = removeProtectedAttributes(readFields(formText));
  const firstNumber = (value = '') => Number(/[\d,]+/.exec(value)?.[0].replaceAll(',', ''));

  const parsed = applicationSchema.safeParse({
    reference: fields['Application reference'],
    applicationDate: parseDate(fields['Application date'] ?? ''),
    dateOfBirth: parseDate(fields['Date of birth'] ?? ''),
    fullName: fields['Full name'],
    employer: fields['Employer'],
    requestedAmount: firstNumber(fields['Requested amount']),
    tenorMonths: firstNumber(fields['Requested tenor']),
    salaryTransferred: /^yes/i.test(fields['Salary transferred to Delta'] ?? ''),
  });

  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new InvalidApplication(problems.join('; '));
  }
  return { form: parsed.data, removedAttributes: removed };
}

/** Facts that code reads from the customer documents without the LLM. */
export function readDocumentFacts(pack: ApplicationPack) {
  const issued = /Issued:\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/.exec(pack.salaryCertificate);
  const issuedDate = issued ? parseDate(issued[1].replace(/\s+/g, ' ')) : null;
  const defaults = /Facilities in default\s+(\S+)/.exec(pack.bureauReport);
  if (!issuedDate || !defaults) {
    throw new InvalidApplication('The certificate issue date or the default status is missing');
  }
  return {
    certificateIssuedDate: issuedDate,
    hasDefault: defaults[1].toLowerCase() !== 'none',
    permanentEmployment: /\bpermanent\b/i.test(pack.salaryCertificate),
  };
}
