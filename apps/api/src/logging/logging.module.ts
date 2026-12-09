import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { IncomingMessage } from 'node:http';
import { randomUUID } from 'node:crypto';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { stripQuery } from './redact';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          transport:
            env.NODE_ENV === 'development'
              ? { target: 'pino-pretty', options: { singleLine: true } }
              : undefined,
          // Correlation ID: the Yemot call ID when there is one, so a call can be traced end to end.
          genReqId: (req: IncomingMessage) => {
            const m = /[?&]ApiCallId=([^&]+)/.exec(req.url ?? '');
            return m?.[1] ? decodeURIComponent(m[1]) : randomUUID();
          },
          serializers: {
            req: (req: { id: unknown; method: string; url: string; raw?: { ip?: string } }) => ({
              id: req.id,
              method: req.method,
              url: stripQuery(req.url),
              // Phone requests come from Yemot's servers: their address is needed to fill in
              // YEMOT_ALLOWED_IPS. Hosts' addresses are not logged.
              ...(req.url.startsWith('/ivr') ? { ip: req.raw?.ip } : {}),
            }),
            res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
          },
          redact: ['req.headers.cookie', 'req.headers.authorization'],
          autoLogging: { ignore: (req: IncomingMessage) => req.url === '/health' },
        },
      }),
    }),
  ],
})
export class LoggingModule {}
