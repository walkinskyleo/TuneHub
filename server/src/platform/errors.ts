
/**
 * 可预期的业务错误：抛出去由 app.ts 的 errorHandler 统一映射成状态码，
 * 路由里就不用每处 try/catch + reply.code(400)。
 */
export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function badRequest(message: string): ApiError {
  return new ApiError(400, message);
}

export function notFound(message = 'not found'): ApiError {
  return new ApiError(404, message);
}

export function conflict(message: string): ApiError {
  return new ApiError(409, message);
}

export function unavailable(message: string): ApiError {
  return new ApiError(503, message);
}

/** 把任意 catch 到的东西收成一句人话（路由/日志共用） */
export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
