import { checkApproval, requiredApprover, type AuthorityLimits } from '../domain/approval.js';
import { InvalidApplication, InvalidStatusChange, NotFound } from '../domain/errors.js';
import { readAuthorityLimits } from '../domain/policy-limits.js';
import type { AssessmentStatus, Recommendation, Role } from '../domain/types.js';
import type { PrismaService } from '../infrastructure/database/prisma.service.js';
import type { KnowledgeService } from './knowledge.service.js';

export interface Actor {
  username: string;
  role: Role;
}

export class ApprovalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledge: KnowledgeService,
  ) {}

  async list() {
    const rows = await this.prisma.assessment.findMany({ orderBy: { createdAt: 'desc' } });
    const limits = await this.authorityLimits().catch(() => null);
    return rows.map((row) => this.withApprover(row, limits));
  }

  async get(id: string) {
    const row = await this.find(id);
    return this.withApprover(row, await this.authorityLimits().catch(() => null));
  }

  async approve(id: string, approver: Actor, comment: string) {
    const assessment = await this.find(id);
    checkApproval(
      {
        status: assessment.status as AssessmentStatus,
        recommendation: assessment.recommendation as Recommendation,
        amount: assessment.recommendedAmount,
        preparedBy: assessment.preparedBy,
        approver,
        comment,
      },
      await this.authorityLimits(),
    );
    return this.decide(id, 'approved', approver, comment);
  }

  /** PM-5: a rejection names the clause that was not met, one this assessment checked. */
  async reject(id: string, approver: Actor, comment: string, clause: string) {
    const assessment = await this.find(id);
    if (assessment.status !== 'pending_approval') {
      throw new InvalidStatusChange(`Only a pending assessment can be rejected`);
    }
    const checked = (assessment.rules as { citation: { clause: string } }[]).map(
      (r) => r.citation.clause,
    );
    // With no rules (the pipeline stopped early) the officer may cite any well-formed clause.
    if (checked.length > 0 && !checked.includes(clause)) {
      throw new InvalidApplication(
        `Clause ${clause} was not checked in this assessment. Use one of: ${[...new Set(checked)].join(', ')}`,
      );
    }
    return this.decide(id, 'rejected', approver, comment, clause);
  }

  /** An offer is issued only after a human approved it. */
  async issue(id: string) {
    const { count } = await this.prisma.assessment.updateMany({
      where: { id, status: 'approved' },
      data: { status: 'issued', issuedAt: new Date() },
    });
    if (count === 0) {
      await this.find(id);
      throw new InvalidStatusChange('Only an approved assessment can be issued');
    }
    return this.get(id);
  }

  private async decide(
    id: string,
    status: 'approved' | 'rejected',
    approver: Actor,
    comment: string,
    clause?: string,
  ) {
    // Checked and written in one transaction: two officers cannot both decide, and an
    // application can never have two approved offers.
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.assessment.findUnique({ where: { id } });
      if (current?.status === 'superseded') {
        throw new InvalidStatusChange(
          'A newer assessment of this application replaced this one. Decide on the newer one.',
        );
      }
      if (status === 'approved') {
        const other = await tx.assessment.findFirst({
          where: {
            applicationId: current?.applicationId,
            id: { not: id },
            status: { in: ['approved', 'issued'] },
          },
        });
        if (other) {
          throw new InvalidStatusChange(
            `${current?.applicationId} already has an ${other.status} offer from another assessment`,
          );
        }
      }
      const { count } = await tx.assessment.updateMany({
        where: { id, status: 'pending_approval' },
        data: {
          status,
          decidedBy: approver.username,
          decidedAt: new Date(),
          decisionComment: comment,
          decisionClause: clause,
        },
      });
      if (count === 0) {
        throw new InvalidStatusChange(
          `Another officer already decided this assessment (${current?.status}). Reload to see it.`,
        );
      }
    });
    return this.get(id);
  }

  private async find(id: string) {
    const row = await this.prisma.assessment.findUnique({ where: { id } });
    if (!row) throw new NotFound(`Assessment ${id} does not exist`);
    return row;
  }

  private async authorityLimits(): Promise<AuthorityLimits> {
    const manual = (await this.knowledge.documents()).filter((d) => d.type === 'procedures').at(-1);
    return readAuthorityLimits(manual ? await this.knowledge.chunksOf(manual.code) : []);
  }

  private withApprover<T extends { recommendation: string; recommendedAmount: number | null }>(
    row: T,
    limits: AuthorityLimits | null,
  ) {
    return {
      ...row,
      approvalRequiredFrom: limits
        ? requiredApprover(row.recommendation as Recommendation, row.recommendedAmount, limits)
        : null,
    };
  }
}
