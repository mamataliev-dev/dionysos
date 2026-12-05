import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { STATUS_CODES } from "node:http";
import type { Response } from "express";
import { describeError } from "./describe-error";

export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
}

function messageOf(exception: HttpException): string {
  const body = exception.getResponse();
  if (typeof body === "string") {
    return body;
  }
  const message = (body as { message?: unknown }).message;
  if (Array.isArray(message)) {
    return message.join("; ");
  }
  return typeof message === "string" ? message : exception.message;
}

interface ClientError extends Error {
  status?: number;
  statusCode?: number;
  expose?: boolean;
}

function isClientError(exception: unknown): exception is ClientError {
  if (!(exception instanceof Error)) {
    return false;
  }
  const e = exception as ClientError;
  const status = e.status ?? e.statusCode;
  return e.expose === true && typeof status === "number" && status >= 400 && status < 500;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = "Internal server error";

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      message = messageOf(exception);
    } else if (isClientError(exception)) {
      // body-parser errors (malformed JSON, oversized body) are not HttpExceptions
      // but carry a 4xx status and a message that is safe to show.
      statusCode = exception.status ?? exception.statusCode ?? statusCode;
      message = exception.message;
    } else {
      // Unexpected errors are logged but never shown to the client.
      this.logger.error(`Unhandled error: ${describeError(exception)}`);
    }

    const body: ErrorBody = { statusCode, error: STATUS_CODES[statusCode] ?? "Error", message };
    response.status(statusCode).json(body);
  }
}
