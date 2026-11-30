import { BadRequestException, CallHandler, ExecutionContext, ForbiddenException, StreamableFile } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { HttpExceptionFilter } from './http-exception.filter';
import { HttpResponseInterceptor } from './http-response.interceptor';

function httpContext(statusCode = 200) {
  const res = {
    statusCode,
    headersSent: false,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
  const ctx = {
    getType: () => 'http',
    switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({}) }),
  } as unknown as ExecutionContext;
  return { ctx, res };
}

const handler = (value: unknown): CallHandler => ({ handle: () => of(value) });

describe('HttpResponseInterceptor', () => {
  const interceptor = new HttpResponseInterceptor();

  it('envuelve la respuesta en { msg, code, data }', async () => {
    const { ctx } = httpContext(201);
    const out = await lastValueFrom(interceptor.intercept(ctx, handler({ id: '1' })));
    expect(out).toEqual({ msg: 'Ok', code: 201, data: { id: '1' } });
  });

  it('deja pasar los archivos sin envolver', async () => {
    const { ctx } = httpContext();
    const file = new StreamableFile(Buffer.from('x'));
    expect(await lastValueFrom(interceptor.intercept(ctx, handler(file)))).toBe(file);
  });

  it('no toca lo que no es HTTP (Socket.IO)', async () => {
    const ctx = { getType: () => 'ws' } as unknown as ExecutionContext;
    expect(await lastValueFrom(interceptor.intercept(ctx, handler({ ok: true })))).toEqual({ ok: true });
  });
});

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();

  it('une los mensajes de validación', () => {
    const { ctx, res } = httpContext();
    filter.catch(new BadRequestException(['Falta el nombre', 'Correo inválido']), ctx);
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ msg: 'Falta el nombre. Correo inválido', code: 400, error: 'Bad Request', data: null });
  });

  it('conserva campos extra como reason', () => {
    const { ctx, res } = httpContext();
    filter.catch(new ForbiddenException({ message: 'Estás lejos', reason: 'FUERA_DE_RADIO' }), ctx);
    expect(res.body).toEqual({ msg: 'Estás lejos', code: 403, error: 'Forbidden', reason: 'FUERA_DE_RADIO', data: null });
  });

  it('los errores inesperados no filtran detalles', () => {
    const { ctx, res } = httpContext();
    filter['logger'].error = jest.fn();
    filter.catch(new Error('conexión a la base caída'), ctx);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ msg: 'Ocurrió un error inesperado', code: 500, error: 'Internal Server Error', data: null });
  });
});
