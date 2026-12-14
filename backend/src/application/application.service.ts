import { readApplicationForm, splitPack } from '../domain/application-form.js';
import { InvalidApplication } from '../domain/errors.js';
import type { PrismaService } from '../infrastructure/database/prisma.service.js';
import { readPdf } from '../infrastructure/documents/pdf.js';

/** Stores customer input. It goes to its own table and is never embedded or searched. */
export class ApplicationService {
  constructor(private readonly prisma: PrismaService) {}

  async submit(bytes: Uint8Array, submittedBy: string): Promise<{ id: string }> {
    let packText: string;
    try {
      packText = (await readPdf(bytes)).map((page) => page.text).join('\n');
    } catch {
      throw new InvalidApplication('The file is not a readable PDF');
    }
    const { form } = readApplicationForm(splitPack(packText).form);
    const id = form.reference;

    if (await this.prisma.application.findUnique({ where: { id } })) {
      throw new InvalidApplication(`Application ${id} has already been submitted`);
    }
    await this.prisma.application.create({ data: { id, packText, submittedBy } });
    return { id };
  }

  async list() {
    const rows = await this.prisma.application.findMany({ orderBy: { id: 'asc' } });
    // Only neutral fields are listed: no name, no protected attributes.
    return rows.map((row) => {
      const { form } = readApplicationForm(splitPack(row.packText).form);
      return {
        id: row.id,
        applicationDate: form.applicationDate,
        requestedAmount: form.requestedAmount,
        tenorMonths: form.tenorMonths,
        submittedBy: row.submittedBy,
      };
    });
  }
}
