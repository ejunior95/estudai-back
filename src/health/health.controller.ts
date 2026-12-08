import { Controller, Get } from '@nestjs/common';

/** Liveness: responde enquanto o processo está de pé (fora do prefixo /api). */
@Controller('health')
export class HealthController {
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
