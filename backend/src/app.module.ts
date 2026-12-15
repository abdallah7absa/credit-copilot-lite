import { join } from 'node:path';
import { Module, type DynamicModule, type InjectionToken, type Provider } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { MulterModule } from '@nestjs/platform-express';
import { ApplicationService } from './application/application.service.js';
import { ApprovalService } from './application/approval.service.js';
import { AskService } from './application/ask.service.js';
import { AssessmentService } from './application/assessment.service.js';
import { AuthService } from './application/auth.service.js';
import { IngestionService } from './application/ingestion.service.js';
import { KnowledgeService } from './application/knowledge.service.js';
import { LoginThrottle } from './application/login-throttle.js';
import { LlmProvider, VectorStore } from './application/ports.js';
import { loadPrompts, PROMPTS } from './application/prompts.js';
import type { Config } from './config.js';
import { PrismaService } from './infrastructure/database/prisma.service.js';
import { FakeLlm } from './infrastructure/llm/fake-llm.js';
import { GeminiLlm } from './infrastructure/llm/gemini-llm.js';
import { LanceVectorStore } from './infrastructure/vector/lance-vector-store.js';
import { AssessmentController } from './web/assessment.controller.js';
import { AuthController } from './web/auth.controller.js';
import { AuthGuard } from './web/auth.js';
import { KnowledgeController } from './web/knowledge.controller.js';

/** The only place that knows which provider is in use. A new provider adds one line here. */
function createLlm(config: Config): LlmProvider {
  if (config.LLM_PROVIDER === 'fake') return new FakeLlm();
  return new GeminiLlm(config.GEMINI_API_KEY!, config.LLM_MODEL, config.EMBEDDING_MODEL);
}

function factory(
  provide: InjectionToken,
  inject: InjectionToken[],
  // The argument types differ per factory and follow the "inject" list.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  build: (...args: any[]) => unknown,
) {
  return { provide, inject, useFactory: build } satisfies Provider;
}

@Module({})
export class AppModule {
  static create(config: Config, llm: LlmProvider = createLlm(config)): DynamicModule {
    return {
      module: AppModule,
      imports: [
        JwtModule.register({
          secret: config.JWT_SECRET,
          signOptions: { expiresIn: '8h', algorithm: 'HS256' },
          // Only the algorithm we sign with is accepted, so a forged header cannot pick another.
          verifyOptions: { algorithms: ['HS256'] },
        }),
        MulterModule.register({ limits: { fileSize: config.MAX_UPLOAD_BYTES, files: 1 } }),
      ],
      controllers: [AuthController, KnowledgeController, AssessmentController],
      providers: [
        { provide: LlmProvider, useValue: llm },
        { provide: LoginThrottle, useValue: new LoginThrottle() },
        { provide: VectorStore, useValue: new LanceVectorStore(config.VECTOR_DIR) },
        { provide: PROMPTS, useValue: loadPrompts(config.PROMPTS_DIR) },
        factory(PrismaService, [], () => new PrismaService(config.DATABASE_URL)),
        factory(AuthService, [PrismaService], (db) => new AuthService(db)),
        factory(KnowledgeService, [PrismaService], (db) => new KnowledgeService(db)),
        factory(
          IngestionService,
          [PrismaService, LlmProvider, VectorStore],
          (db, model, vectors) =>
            new IngestionService(db, model, vectors, join(config.CORPUS_DIR, 'policy')),
        ),
        factory(
          AskService,
          [KnowledgeService, LlmProvider, VectorStore, PROMPTS],
          (knowledge, model, vectors, prompts) =>
            new AskService(knowledge, model, vectors, prompts, {
              topK: config.RETRIEVAL_TOP_K,
              threshold: config.RELEVANCE_THRESHOLD,
            }),
        ),
        factory(ApplicationService, [PrismaService], (db) => new ApplicationService(db)),
        factory(
          AssessmentService,
          [PrismaService, KnowledgeService, LlmProvider, PROMPTS],
          (db, knowledge, model, prompts) => new AssessmentService(db, knowledge, model, prompts),
        ),
        factory(
          ApprovalService,
          [PrismaService, KnowledgeService],
          (db, knowledge) => new ApprovalService(db, knowledge),
        ),
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    };
  }
}
