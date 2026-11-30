import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

/**
 * Errores de toda la API con el mismo formato que las respuestas exitosas:
 * `{ msg, code, error, data: null }` y, si la excepción los trae, campos extra como `reason`.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() !== 'http') return;
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) return;

    const { code, msg, extra } = this.describe(exception);
    res.status(code).json({ msg, code, error: STATUS_TEXT[code] ?? 'Error', ...extra, data: null });
  }

  private describe(exception: unknown): { code: number; msg: string; extra: Record<string, unknown> } {
    if (exception instanceof HttpException) {
      const code = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') return { code, msg: body, extra: {} };
      const { message, statusCode: _status, error: _error, ...extra } = body as Record<string, unknown>;
      const msg = Array.isArray(message) ? message.join('. ') : String(message ?? exception.message);
      return { code, msg, extra };
    }

    // findUniqueOrThrow / update sobre un registro que no existe
    if (exception instanceof Prisma.PrismaClientKnownRequestError && exception.code === 'P2025') {
      return { code: HttpStatus.NOT_FOUND, msg: 'El registro no existe', extra: {} };
    }

    this.logger.error(exception instanceof Error ? (exception.stack ?? exception.message) : String(exception));
    return { code: HttpStatus.INTERNAL_SERVER_ERROR, msg: 'Ocurrió un error inesperado', extra: {} };
  }
}
