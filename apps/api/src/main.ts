import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { ENV } from './config/config.module';
import type { Env } from './config/env';
import { configureApp } from './configure-app';

// Local development reads the repository-root .env; containers get real env vars.
const rootEnv = resolve(__dirname, '../../../.env');
if (process.env.NODE_ENV !== 'production' && existsSync(rootEnv)) {
  process.loadEnvFile(rootEnv);
}

async function bootstrap(): Promise<void> {
  const runtime = process.env.RUNTIME === 'serverless' ? 'serverless' : 'server';
  const app = await NestFactory.create<NestExpressApplication>(AppModule.for(runtime), {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  const env = app.get<Env>(ENV);
  configureApp(app, env);
  await app.listen(env.PORT, '0.0.0.0');
  app.get(Logger).log(`API listening on port ${env.PORT}`);
}

void bootstrap();
