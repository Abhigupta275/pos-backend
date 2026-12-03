import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const IdempotencyKeyHeader = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest<{ headers: Record<string, string> }>();
    return (
      request.headers['idempotency-key'] ||
      request.headers['Idempotency-Key'] ||
      undefined
    );
  },
);
