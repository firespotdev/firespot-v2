import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

const UNEXPECTED_MESSAGE = 'Something went wrong on our side. Please try again.';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    // An unexpected error's text can name servers, files or queries: log it,
    // and tell the client only that something went wrong.
    const exceptionResponse =
      exception instanceof HttpException
        ? exception.getResponse()
        : { statusCode: status, message: UNEXPECTED_MESSAGE };

    const message =
      exception instanceof HttpException
        ? typeof exceptionResponse === 'object' && exceptionResponse !== null
          ? (exceptionResponse as any).message || exceptionResponse
          : exceptionResponse
        : (exception as Error)?.message || 'Internal server error';

    const errorDetails = {
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message,
    };

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} ${status} - Message: ${JSON.stringify(message)}`,
        (exception as Error)?.stack,
      );
    } else {
      this.logger.warn(
        `${request.method} ${request.url} ${status} - Message: ${JSON.stringify(message)}`,
      );
    }

    response.status(status).json(
      typeof exceptionResponse === 'object' && exceptionResponse !== null
        ? exceptionResponse
        : errorDetails,
    );
  }
}
