import { SkipThrottle } from '@nestjs/throttler';

/** Os limites do `RateLimitModule`, pelo nome. */
export const RATE_LIMITS = ['minute', 'day'] as const;

/**
 * Tira a rota (ou o controller) do rate limit. `@SkipThrottle()` sem argumento
 * só pula o limite `default`, que aqui não existe: os nossos têm nome.
 */
export const SkipRateLimit = (): MethodDecorator & ClassDecorator =>
  SkipThrottle(Object.fromEntries(RATE_LIMITS.map((name) => [name, true])));
