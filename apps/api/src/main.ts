import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Server as HttpServer } from 'http';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { parseAllowedOrigins } from './common/security';
import { RealtimeGateway } from './realtime/realtime.gateway';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  app.enableShutdownHooks();

  // Security headers
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());

  // Restrictive CORS from ALLOWED_ORIGINS
  const allowedOrigins = parseAllowedOrigins(process.env.ALLOWED_ORIGINS);
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} not allowed by CORS`), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  app.setGlobalPrefix('api');
  app.useGlobalFilters(new AllExceptionsFilter());

  // Swagger / OpenAPI docs at /api/docs
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Krikbuzz Live API')
    .setDescription(
      'Real-time cricket match centre API with native WebSocket (/ws), predictions, leaderboard, AI-moderated fan chat, and grounded Ask the Match Q&A.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(process.env.PORT || 4000);
  await app.listen(port, '0.0.0.0');

  // Attach native `ws` server on /ws directly onto the underlying HTTP server
  const httpServer = app.getHttpServer() as HttpServer;
  const realtimeGateway = app.get(RealtimeGateway);
  realtimeGateway.attach(httpServer);

  logger.log(`Krikbuzz Live API listening on http://localhost:${port}/api`);
  logger.log(`Swagger docs available at http://localhost:${port}/api/docs`);
  logger.log(`Native WebSocket listening at ws://localhost:${port}/ws?matchId=demo&since=0`);
}

bootstrap().catch((err) => {
  console.error('Fatal bootstrap error:', err);
  process.exit(1);
});
