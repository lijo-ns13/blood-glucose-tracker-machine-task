import type { ErrorRequestHandler } from 'express';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { ZodError } from 'zod';
import { AppError, ValidationError } from '../errors/AppError';
import { env } from '../../config/env';
import { logger } from '../../config/logger';

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof ZodError) {
    const validationError = new ValidationError(
      'Validation failed',
      error.issues.map((issue) => {
        const fieldPath = issue.path
          .filter((part) => part !== 'body' && part !== 'query' && part !== 'params')
          .join('.');
        const fallbackField =
          issue.path[0] === 'query' ? 'query' : issue.path[0] === 'params' ? 'params' : 'body';

        return {
          field: fieldPath || fallbackField,
          message: issue.message,
        };
      }),
    );
    response.status(validationError.statusCode).json({
      success: false,
      message: validationError.message,
      errors: validationError.errors,
    });
    return;
  }

  if (error instanceof PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      response.status(409).json({
        success: false,
        message: 'Resource already exists',
        code: 'CONFLICT',
      });
      return;
    }

    if (error.code === 'P2025') {
      response.status(404).json({
        success: false,
        message: 'Resource not found',
        code: 'NOT_FOUND',
      });
      return;
    }
  }

  if (error instanceof AppError) {
    const body: {
      success: false;
      message: string;
      code: string;
      errors?: Array<{ field: string; message: string }>;
    } = {
      success: false,
      message: error.message,
      code: error.code,
    };

    if (error instanceof ValidationError) {
      body.errors = error.errors;
    }

    response.status(error.statusCode).json(body);
    return;
  }

  logger.error({ err: error }, 'Unhandled server error');
  response.status(500).json({
    success: false,
    message: env.NODE_ENV === 'production' ? 'Internal server error' : 'Internal server error',
  });
};
