import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import { prompts } from '@klikerim/domain';
import {
  parseYemotRequest,
  renderPrompt,
  renderTechnicalProblem,
  YemotRequestError,
} from '@klikerim/yemot';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { CallFlowService } from './call-flow.service';
import { CallRateLimiter } from './call-rate-limiter';
import { YemotTokenGuard } from './yemot-token.guard';

type Params = Record<string, string | string[] | undefined>;

/**
 * The Yemot API extension link points here. The controller stays thin: parse, delegate, render.
 * Yemot may send GET or POST depending on the extension settings; both are accepted.
 */
@Controller('ivr/yemot')
@UseGuards(YemotTokenGuard)
export class YemotController {
  private readonly limiter: CallRateLimiter;

  constructor(
    private readonly calls: CallFlowService,
    @InjectPinoLogger(YemotController.name) private readonly log: PinoLogger,
    @Inject(ENV) env: Env,
  ) {
    this.limiter = new CallRateLimiter(env.IVR_REQUESTS_PER_CALL_10S);
  }

  @Get()
  @HttpCode(200)
  @Header('Content-Type', 'text/plain; charset=utf-8')
  get(@Query() query: Params): Promise<string> {
    return this.step(query);
  }

  @Post()
  @HttpCode(200)
  @Header('Content-Type', 'text/plain; charset=utf-8')
  post(@Query() query: Params, @Body() body: Params | undefined): Promise<string> {
    return this.step({ ...query, ...(body ?? {}) });
  }

  private async step(params: Params): Promise<string> {
    let req;
    try {
      req = parseYemotRequest(params);
    } catch (e) {
      if (e instanceof YemotRequestError) throw new BadRequestException(e.message);
      throw e;
    }
    if (!req.hangup && !this.limiter.allow(req.callId)) {
      this.log.warn({ callId: req.callId }, 'IVR call over its request limit');
      return renderPrompt(
        { speech: [{ kind: 'text', text: prompts.goodbye }], action: { type: 'hangup' } },
        null,
      );
    }
    try {
      if (req.hangup) {
        await this.calls.end(req.callId);
        return '';
      }
      return await this.calls.next(req);
    } catch (e) {
      // Database down or an unexpected bug: the caller hears a clear message, never silence.
      this.log.error({ err: e, callId: req.callId }, 'IVR step failed');
      return renderTechnicalProblem(prompts.technicalProblem);
    }
  }
}
