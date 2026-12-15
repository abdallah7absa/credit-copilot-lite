import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module.js';
import type { LlmProvider } from './application/ports.js';
import { ROOT, type Config } from './config.js';
import { ErrorFilter } from './web/errors.filter.js';

export async function createApp(config: Config, llm?: LlmProvider, { quiet = false } = {}) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.create(config, llm), {
    logger: quiet || process.env.VITEST ? ['error'] : ['log', 'warn', 'error'],
  });

  const logger = new Logger('Request');
  app.use((req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    req.requestId = requestId;
    res.setHeader('x-request-id', requestId);
    res.setHeader('x-content-type-options', 'nosniff');
    // The app may not be shown inside another site's frame (clickjacking on the sign-in form).
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('referrer-policy', 'no-referrer');
    // API answers carry tokens and customer data: browsers and proxies must not keep them.
    if (req.path.startsWith('/api/')) res.setHeader('cache-control', 'no-store');
    res.on('finish', () => logger.log(`${requestId} ${req.method} ${req.path} ${res.statusCode}`));
    next();
  });

  app.setGlobalPrefix('api');
  app.useGlobalFilters(new ErrorFilter());
  app.enableShutdownHooks();

  const openApi = new DocumentBuilder().setTitle('Credit Copilot Lite').addBearerAuth().build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, openApi));

  const frontend = join(ROOT, 'frontend/dist');
  if (existsSync(frontend)) app.useStaticAssets(frontend);
  return app;
}
