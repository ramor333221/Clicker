import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Env } from './config/env';
import { KlikerimIoAdapter } from './realtime/io-adapter';

/** HTTP setup shared by the real server and the integration tests, so tests run what ships. */
export function configureApp(app: NestExpressApplication, env: Env): void {
  // Security headers. The API serves JSON, text for Yemot and audio, never HTML pages.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cookieParser());
  // Only Caddy (on the private Docker network) sits in front: trust it for the client address.
  app.set('trust proxy', 'loopback, uniquelocal');
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true });
  app.useWebSocketAdapter(new KlikerimIoAdapter(app, env.WEB_ORIGIN));
  // Graceful shutdown on SIGTERM: stop accepting, finish in-flight requests, close the DB pool.
  app.enableShutdownHooks();
}
