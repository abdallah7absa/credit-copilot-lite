import { Body, Controller, Get, HttpCode, Inject, Logger, Post, Req } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { z } from 'zod';
import { AskService } from '../application/ask.service.js';
import { IngestionService } from '../application/ingestion.service.js';
import { KnowledgeService } from '../application/knowledge.service.js';
import { OFFICERS, Roles } from './auth.js';
import { ApiZodBody, ZodBody } from './validation.js';

const askSchema = z.object({ question: z.string().trim().min(3).max(500) });

@ApiBearerAuth()
@Controller()
export class KnowledgeController {
  private readonly logger = new Logger('Ask');

  constructor(
    @Inject(IngestionService) private readonly ingestion: IngestionService,
    @Inject(KnowledgeService) private readonly knowledge: KnowledgeService,
    @Inject(AskService) private readonly asking: AskService,
  ) {}

  @Get('documents')
  documents() {
    return this.knowledge.documents();
  }

  @Roles(...OFFICERS)
  @HttpCode(200)
  @Post('documents/ingest')
  ingest() {
    return this.ingestion.ingestAll();
  }

  @HttpCode(200)
  @Post('ask')
  @ApiZodBody(askSchema)
  async ask(
    @Body(new ZodBody(askSchema)) body: z.infer<typeof askSchema>,
    @Req() request: { requestId: string },
  ) {
    const answer = await this.asking.ask(body.question);
    const chunks = answer.retrieved.map((r) => r.chunkId).join(',');
    this.logger.log(`${request.requestId} tokens=${answer.tokens} chunks=${chunks}`);
    return answer;
  }
}
