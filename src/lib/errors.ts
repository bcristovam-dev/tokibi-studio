export class AppError extends Error {
  public readonly code: string;
  public readonly httpStatus: number;
  public readonly safeMessage: string;
  public readonly details?: unknown;

  constructor(params: {
    code: string;
    httpStatus: number;
    safeMessage: string;
    cause?: unknown;
    details?: unknown;
  }) {
    super(params.safeMessage, { cause: params.cause });
    this.name = "AppError";
    this.code = params.code;
    this.httpStatus = params.httpStatus;
    this.safeMessage = params.safeMessage;
    this.details = params.details;
  }
}

export class SsrfBlockedError extends AppError {
  constructor(safeMessage = "Requisição bloqueada pela política anti-SSRF.", details?: unknown) {
    super({
      code: "SSRF_BLOCKED",
      httpStatus: 403,
      safeMessage,
      details,
    });
    this.name = "SsrfBlockedError";
  }
}

export class ValidationError extends AppError {
  constructor(safeMessage = "Dados de entrada inválidos.", details?: unknown) {
    super({
      code: "VALIDATION_ERROR",
      httpStatus: 400,
      safeMessage,
      details,
    });
    this.name = "ValidationError";
  }
}
