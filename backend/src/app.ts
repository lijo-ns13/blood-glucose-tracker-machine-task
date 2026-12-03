import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRoutes from './modules/auth/routes/auth.routes';
import { env } from './config/env';
import { errorHandler } from './common/middleware/errorHandler';
import { notFoundHandler } from './common/middleware/notFoundHandler';
import readingRoutes from './modules/readings/routes/reading.routes';
import reportRoutes from './modules/reports/routes/report.routes';

export function createApp(): Express {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.disable('x-powered-by');

  app.get("/",(_request,response)=>{
    response.status(200).json({
      success:true,
      message:"Home page"
    })
  })
  app.get('/health', (_request, response) => {
    response.status(200).json({
      success: true,
      message: 'Service is healthy',
      data: {
        status: 'ok',
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/readings', readingRoutes);
  app.use('/api/v1/reports', reportRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
