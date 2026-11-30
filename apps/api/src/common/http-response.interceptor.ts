import { CallHandler, ExecutionContext, Injectable, NestInterceptor, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { map, Observable } from 'rxjs';

/** Respuesta exitosa de toda la API. */
export interface ApiResponse<T> {
  msg: string;
  code: number;
  data: T;
}

/**
 * Envuelve las respuestas 2xx en `{ msg, code, data }`.
 * Los archivos (exportaciones PDF/XLSX) y lo que no es HTTP (Socket.IO) pasan sin tocar.
 */
@Injectable()
export class HttpResponseInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();
    const res = ctx.switchToHttp().getResponse<Response>();

    return next.handle().pipe(
      map((data): unknown => {
        if (data instanceof StreamableFile) return data;
        return { msg: 'Ok', code: res.statusCode, data: data ?? null } satisfies ApiResponse<unknown>;
      }),
    );
  }
}
