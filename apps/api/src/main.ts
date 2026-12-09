import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { ENV } from './config/config.module';
import type { Env } from './config/env';

// Local development reads the repository-root .env; containers get real env vars.
const rootEnv = resolve(__dirname, '../../../.env');
if (process.env.NODE_ENV !== 'production' && existsSync(rootEnv)) {
  process.loadEnvFile(rootEnv);
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  const env = app.get<Env>(ENV);

  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true });
  // Graceful shutdown on SIGTERM: stop accepting, finish in-flight requests, close the DB pool.
  app.enableShutdownHooks();

  await app.listen(env.PORT, '0.0.0.0');
  app.get(Logger).log(`API listening on port ${env.PORT}`);
}

void bootstrap();
