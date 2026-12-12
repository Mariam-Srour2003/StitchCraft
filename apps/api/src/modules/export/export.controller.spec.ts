import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ExportController } from './export.controller';
import { ExportService } from './export.service';

class FakeAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    context.switchToHttp().getRequest().user = { id: 'user-1', email: 'a@example.com' };
    return true;
  }
}

describe('ExportController board pages', () => {
  let app: INestApplication;
  const exportService = { generate: jest.fn(), boardPages: jest.fn() };

  beforeEach(async () => {
    exportService.boardPages.mockReset();
    const moduleRef = await Test.createTestingModule({
      controllers: [ExportController],
      providers: [{ provide: ExportService, useValue: exportService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(FakeAuthGuard)
      .compile();
    app = moduleRef.createNestApplication();
    // Same validation settings as main.ts.
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  afterEach(() => app.close());

  it('GET /exports/:id/boards.pdf streams the PDF as a download, A4 by default', async () => {
    exportService.boardPages.mockResolvedValueOnce({
      filename: 'sunny-boards-a4.pdf',
      pdf: Buffer.from('%PDF-1.3 fake'),
    });

    const response = await request(app.getHttpServer()).get('/exports/pattern-1/boards.pdf');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('application/pdf');
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename="sunny-boards-a4.pdf"',
    );
    expect(Buffer.from(response.body as Buffer).toString('latin1')).toBe('%PDF-1.3 fake');
    expect(exportService.boardPages).toHaveBeenCalledWith('user-1', 'pattern-1', 'a4');
  });

  it('passes ?paper=letter through', async () => {
    exportService.boardPages.mockResolvedValueOnce({ filename: 'x.pdf', pdf: Buffer.from('%PDF') });
    await request(app.getHttpServer()).get('/exports/pattern-1/boards.pdf?paper=letter');
    expect(exportService.boardPages).toHaveBeenCalledWith('user-1', 'pattern-1', 'letter');
  });

  it('rejects an unknown paper size', async () => {
    const response = await request(app.getHttpServer()).get(
      '/exports/pattern-1/boards.pdf?paper=a3',
    );
    expect(response.status).toBe(400);
    expect(exportService.boardPages).not.toHaveBeenCalled();
  });
});
