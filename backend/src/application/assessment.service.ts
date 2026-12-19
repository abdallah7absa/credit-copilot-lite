import { z } from 'zod';
import {
  readApplicationForm,
  readDocumentFacts,
  splitPack,
  type ApplicationForm,
  type ApplicationPack,
} from '../domain/application-form.js';
import { assess, type AssessmentOutcome } from '../domain/assessment.js';
import { findInForce, selectPolicyEdition } from '../domain/documents.js';
import {
  AssessmentInProgress,
  DomainError,
  InvalidLLMOutput,
  InvalidStatusChange,
  isSystemFailure,
  NotFound,
  PolicyLimitNotFound,
  UnverifiedExtraction,
} from '../domain/errors.js';
import { renderMemo } from '../domain/memo.js';
import { readPolicyLimits, type PolicyLimits } from '../domain/policy-limits.js';
import { findRate } from '../domain/pricing.js';
import { maskPersonalData } from '../domain/privacy.js';
import { findInstructions, isConsistent, readSalaryTable } from '../domain/tamper.js';
import type { Citation } from '../domain/types.js';
import { verifyExtraction, type Extraction } from '../domain/verification.js';
import type { PrismaService } from '../infrastructure/database/prisma.service.js';
import type { KnowledgeService } from './knowledge.service.js';
import { parseLlmJson } from './llm-json.js';
import type { LlmProvider } from './ports.js';
import type { Prompts } from './prompts.js';

const quoted = <T extends z.ZodType>(value: T) =>
  z.object({ value, quotedText: z.string().min(1) });

export const extractionSchema = z.object({
  netMonthlyIncome: quoted(z.number().positive()),
  existingMonthlyObligations: quoted(z.number().nonnegative()),
  employmentStartDate: quoted(z.iso.date()),
  bureauScore: quoted(z.number().int().min(0).max(1000)),
});

// A memo is a few sentences; anything far longer means the model went off track.
const memoSchema = z.object({ memo: z.string().min(1).max(4000) });

/** What each memo placeholder means, so the model cannot put a figure in the wrong place. */
const PLACEHOLDER_MEANINGS: Record<string, string> = {
  requestedAmount: 'the amount the applicant requested, in EGP',
  tenorMonths: 'the requested tenor, in months',
  recommendation: 'the recommendation',
  recommendedAmount: 'the amount recommended, in EGP',
  installment: 'the monthly installment of the requested amount, in EGP',
  debtBurdenRatio: "the applicant's debt burden ratio with the requested loan",
  maxDebtBurdenRatio: 'the maximum debt burden ratio the policy allows',
  maximumEligibleAmount: 'the largest amount the applicant can afford, in EGP',
  annualRate: 'the annual interest rate',
};

/** Everything collected while the pipeline runs, so a failure still leaves a record. */
interface Run {
  steps: string[];
  chunkIds: string[];
  removedAttributes: string[];
  tokens: number;
  policyEdition: string | null;
}

interface Decision extends AssessmentOutcome {
  memo: string;
  referralReason: string | null;
}

export class AssessmentService {
  /** Applications being assessed right now, so a double click cannot start a second run. */
  private readonly running = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledge: KnowledgeService,
    private readonly llm: LlmProvider,
    private readonly prompts: Prompts,
  ) {}

  /** Runs the fixed pipeline. Any expected failure becomes "Refer to human", never a guess. */
  async assessApplication(applicationId: string, preparedBy: string, requestId: string) {
    if (this.running.has(applicationId)) {
      throw new AssessmentInProgress(
        `${applicationId} is already being assessed. Wait for that result instead of starting another.`,
      );
    }
    this.running.add(applicationId);
    try {
      return await this.assessOnce(applicationId, preparedBy, requestId);
    } finally {
      this.running.delete(applicationId);
    }
  }

  private async assessOnce(applicationId: string, preparedBy: string, requestId: string) {
    const application = await this.prisma.application.findUnique({ where: { id: applicationId } });
    if (!application) throw new NotFound(`Application ${applicationId} does not exist`);

    // Once a human approved an offer, a new assessment could lead to a second offer.
    const decided = await this.prisma.assessment.findFirst({
      where: { applicationId, status: { in: ['approved', 'issued'] } },
    });
    if (decided) {
      throw new InvalidStatusChange(
        `${applicationId} already has an ${decided.status} offer, so it cannot be assessed again`,
      );
    }

    const run: Run = {
      steps: [],
      chunkIds: [],
      removedAttributes: [],
      tokens: 0,
      policyEdition: null,
    };
    let decision: Decision;
    try {
      decision = await this.runPipeline(application.packText, run);
    } catch (error) {
      // An outage says nothing about the customer: save nothing and let the officer retry.
      if (!(error instanceof DomainError) || isSystemFailure(error)) throw error;
      run.steps.push(`failed: ${error.name}: ${error.message}`);
      decision = referral(`${error.name}: ${error.message}`);
    }

    // The new assessment replaces any older one still waiting, so only one can be approved.
    const [, created] = await this.prisma.$transaction([
      this.prisma.assessment.updateMany({
        where: { applicationId, status: 'pending_approval' },
        data: { status: 'superseded' },
      }),
      this.prisma.assessment.create({
        data: {
          applicationId,
          requestId,
          status: 'pending_approval',
          recommendation: decision.recommendation,
          recommendedAmount: decision.recommendedAmount,
          policyEdition: run.policyEdition,
          referralReason: decision.referralReason,
          memo: decision.memo,
          calculation: decision.calculation ? { ...decision.calculation } : undefined,
          rules: decision.rules.map((r) => ({ ...r, citation: { ...r.citation } })),
          steps: run.steps,
          chunkIds: run.chunkIds,
          removedAttributes: run.removedAttributes,
          tokens: run.tokens,
          preparedBy,
        },
      }),
    ]);
    return created;
  }

  private async runPipeline(packText: string, run: Run): Promise<Decision> {
    // Steps 1 and 2: read and validate the form, without the protected attributes.
    const pack = splitPack(packText);
    const { form, removedAttributes } = readApplicationForm(pack.form);
    run.removedAttributes = removedAttributes;
    run.steps.push('load_application', 'remove_protected_attributes');

    // Step 3: the edition in force on the application date.
    const documents = await this.knowledge.documents();
    const policy = selectPolicyEdition(documents, form.applicationDate);
    run.policyEdition = policy.code;
    run.steps.push('select_policy_edition');

    // Step 4: the LLM extracts, code verifies.
    const documentFacts = readDocumentFacts(pack);
    const { extraction, tamperFindings } = await this.extract(pack, form, run);
    run.steps.push('extract_and_verify');

    // Step 5: the clauses that apply.
    const { limits, rate } = await this.retrieveLimits(documents, policy.code, form, run);
    run.steps.push('retrieve_policy_clauses');

    // Step 6: code calculates and decides.
    const outcome = assess(
      {
        applicationDate: form.applicationDate,
        dateOfBirth: form.dateOfBirth,
        requestedAmount: form.requestedAmount,
        tenorMonths: form.tenorMonths,
        employer: form.employer,
        netMonthlyIncome: extraction.netMonthlyIncome.value,
        existingMonthlyObligations: extraction.existingMonthlyObligations.value,
        employmentStartDate: extraction.employmentStartDate.value,
        bureauScore: extraction.bureauScore.value,
        ...documentFacts,
        tamperFindings,
        rate,
      },
      limits,
    );
    run.steps.push('calculate_and_check_rules');

    // Step 7: the memo. If the model cannot write a valid one, a human takes over.
    try {
      const memo = await this.draftMemo(outcome, form, limits, run);
      run.steps.push('draft_memo', 'saved_as_pending');
      return { ...outcome, memo, referralReason: referralReason(outcome) };
    } catch (error) {
      if (!(error instanceof DomainError) || isSystemFailure(error)) throw error;
      run.steps.push(`draft_memo failed: ${error.message}`, 'saved_as_pending');
      const reason = `${error.name}: ${error.message}`;
      return {
        ...outcome,
        recommendation: 'refer',
        memo: fallbackMemo(reason),
        referralReason: reason,
      };
    }
  }

  private async extract(pack: ApplicationPack, form: ApplicationForm, run: Run) {
    const salaryCertificate = maskPersonalData(pack.salaryCertificate, form.fullName);
    const bureauReport = maskPersonalData(pack.bureauReport, form.fullName);

    const tamperFindings = [salaryCertificate, bureauReport]
      .flatMap(findInstructions)
      .map((found) => `instruction-like text: "${found}"`);
    const table = readSalaryTable(salaryCertificate);
    if (table && !isConsistent(table)) {
      tamperFindings.push('net income does not equal gross salary minus deductions');
    }
    if (tamperFindings.length > 0) run.steps.push('tampering_detected');

    const completion = await this.llm.complete({
      task: 'extract',
      system: this.prompts.extract,
      user:
        `<salary_certificate>\n${salaryCertificate}\n</salary_certificate>\n\n` +
        `<bureau_report>\n${bureauReport}\n</bureau_report>`,
    });
    run.tokens += completion.tokens;

    const extraction: Extraction = parseLlmJson(completion.text, extractionSchema);
    verifyExtraction(extraction, { salaryCertificate, bureauReport });

    // A quote check cannot catch an injected figure, so compare with the salary table itself.
    if (!table || table.net !== extraction.netMonthlyIncome.value) {
      throw new UnverifiedExtraction('The extracted net income is not the one in the salary table');
    }
    return { extraction, tamperFindings };
  }

  private async retrieveLimits(
    documents: Awaited<ReturnType<KnowledgeService['documents']>>,
    policyCode: string,
    form: ApplicationForm,
    run: Run,
  ) {
    const date = form.applicationDate;
    const product = findInForce(documents, 'product_sheet', date);
    const circular = findInForce(documents, 'circular', date);
    const pricing = findInForce(documents, 'pricing', date);
    // Approval procedures apply at the time of the decision, so the newest manual is used.
    const procedures = documents.filter((d) => d.type === 'procedures').at(-1);
    if (!product || !pricing || !procedures) {
      throw new PolicyLimitNotFound(`A required document was not in force on ${date}`);
    }

    const limits = readPolicyLimits({
      policy: await this.knowledge.chunksOf(policyCode),
      productSheet: await this.knowledge.chunksOf(product.code),
      procedures: await this.knowledge.chunksOf(procedures.code),
      circular: circular ? await this.knowledge.chunksOf(circular.code) : [],
    });

    const [rates] = await this.knowledge.chunksOf(pricing.code);
    const segment = form.salaryTransferred ? 'payroll_transfer' : 'standard';
    const percent = findRate(rates.text, form.tenorMonths, segment, date);
    const rateCitation: Citation = {
      chunkId: rates.id,
      documentCode: pricing.code,
      clause: 'RATES',
    };

    run.chunkIds = [...new Set([...citedChunks(limits), rates.id])].sort();
    return {
      limits,
      rate: percent === null ? null : { annualRatePercent: percent, citation: rateCitation },
    };
  }

  private async draftMemo(
    outcome: AssessmentOutcome,
    form: ApplicationForm,
    limits: PolicyLimits,
    run: Run,
  ): Promise<string> {
    const money = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
    const values: Record<string, string> = {
      requestedAmount: money(form.requestedAmount),
      tenorMonths: String(form.tenorMonths),
      recommendation: outcome.recommendation.replace('_', ' '),
    };
    if (outcome.recommendedAmount !== null) {
      values.recommendedAmount = money(outcome.recommendedAmount);
    }
    const { calculation } = outcome;
    if (calculation) {
      values.installment = money(calculation.monthlyInstallment);
      values.debtBurdenRatio = `${(calculation.debtBurdenRatio * 100).toFixed(2)}%`;
      values.maxDebtBurdenRatio = `${limits.maxDbrPercent.value}%`;
      values.maximumEligibleAmount = money(calculation.maximumEligibleAmount);
      values.annualRate = `${calculation.annualRatePercent}%`;
    }

    // The model is told which rules passed, but is given no figures at all.
    const input = [
      `Recommendation: ${values.recommendation}`,
      'Placeholders:',
      ...Object.keys(values).map((name) => `- {{${name}}}: ${PLACEHOLDER_MEANINGS[name]}`),
      'Rules:',
      ...outcome.rules.map((r) => `- ${r.rule}: ${r.result} (clause ${r.citation.clause})`),
    ].join('\n');

    for (let attempt = 1; ; attempt++) {
      const completion = await this.llm.complete({
        task: 'memo',
        system: this.prompts.memo,
        user: input,
      });
      run.tokens += completion.tokens;
      try {
        return renderMemo(parseLlmJson(completion.text, memoSchema).memo, values);
      } catch (error) {
        if (!(error instanceof InvalidLLMOutput) || attempt === 2) throw error;
      }
    }
  }
}

function citedChunks({ clauses, ...limits }: PolicyLimits): string[] {
  return [
    ...Object.values(limits).map((limit) => limit.citation.chunkId),
    ...Object.values(clauses).map((citation) => citation.chunkId),
  ];
}

function referralReason(outcome: AssessmentOutcome): string | null {
  if (outcome.recommendation !== 'refer') return null;
  return outcome.rules
    .filter((r) => r.result === 'refer')
    .map((r) => `${r.rule} (${r.citation.clause}): ${r.actual}`)
    .join('; ');
}

const fallbackMemo = (reason: string) => `Referred to a credit officer. ${reason}`;

function referral(reason: string): Decision {
  return {
    recommendation: 'refer',
    recommendedAmount: null,
    calculation: null,
    rules: [],
    memo: fallbackMemo(reason),
    referralReason: reason,
  };
}
