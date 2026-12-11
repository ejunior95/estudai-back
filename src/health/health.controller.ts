import { Controller, Get } from '@nestjs/common';
import { SkipRateLimit } from '../rate-limit/rate-limits.js';

/**
 * Liveness: responde enquanto o processo está de pé (fora do prefixo /api).
 * Fora do rate limit: o healthcheck do Railway bate aqui o tempo todo.
 */
@Controller('health')
@SkipRateLimit()
export class HealthController {
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
