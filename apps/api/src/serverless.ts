import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { ENV } from './config/config.module';
import type { Env } from './config/env';
import { configureApp } from './configure-app';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

let ready: Promise<Handler> | null = null;

/** Builds the app once per function instance; later requests reuse it. */
async function boot(): Promise<Handler> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.for('serverless'), {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  configureApp(app, app.get<Env>(ENV));
  await app.init();
  return app.getHttpAdapter().getInstance() as Handler;
}

/** The Vercel function: every request goes to the same Nest app as on a server. */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  ready ??= boot().catch((e: unknown) => {
    ready = null; // try again on the next request
    throw e;
  });
  (await ready)(req, res);
}
