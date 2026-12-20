import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { securityHeaders, trustProxySetting } from './common/security/security-headers';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Pattern saves carry the whole RLE grid plus stitching progress. Express's
  // default 100 kB JSON limit rejects detailed patterns (a converted photo is
  // easily 150 kB+); the worst case - a 500x500 grid where every cell differs,
  // plus its progress grid - is about 4 MB, so 8 MB leaves headroom while
  // still bounding request size.
  app.useBodyParser('json', { limit: '8mb' });

  // Behind a reverse proxy, TRUST_PROXY lets request.ip be the client's
  // address, which the rate limits key on.
  const trustProxy = trustProxySetting(process.env.TRUST_PROXY);
  if (trustProxy !== null) app.set('trust proxy', trustProxy);
  app.disable('x-powered-by');
  app.use(securityHeaders);

  app.setGlobalPrefix('api');
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:4200', credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  // Stored files (uploads, exports) are NOT served statically: StorageController
  // serves them at /api/storage/<key> only through signed, expiring links.

  const port = process.env.PORT ? Number(process.env.PORT) : 3000;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`Hobbygrid API listening on http://localhost:${port}/api`);
}

bootstrap();
