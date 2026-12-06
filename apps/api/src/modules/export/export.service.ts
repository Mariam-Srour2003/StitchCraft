import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';

import { ExportResponse, Pattern } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { toPatternDto } from '../patterns/patterns.mapper';
import { STORAGE_ADAPTER, StorageAdapter } from '../storage/storage-adapter';
import { buildChartPdf } from './build-chart-pdf';
import { buildChartSvg } from './build-chart-svg';
import { buildMaterialsListCsv } from './build-materials-list';
import { buildPaintByNumberPdf } from './build-paint-by-number-pdf';

@Injectable()
export class ExportService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
  ) {}

  async generate(userId: string, patternId: string): Promise<ExportResponse> {
    const pattern = await this.getOwnedPattern(userId, patternId);

    const svg = buildChartSvg(pattern);
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    const pdf = await buildChartPdf(pattern);
    const pbnPdf = await buildPaintByNumberPdf(pattern);
    const csv = buildMaterialsListCsv(pattern);

    const keys = exportKeys(pattern.id);
    await Promise.all([
      this.storage.put(keys.svg, Buffer.from(svg), 'image/svg+xml'),
      this.storage.put(keys.png, png, 'image/png'),
      this.storage.put(keys.pdf, pdf, 'application/pdf'),
      this.storage.put(keys.paintByNumberPdf, pbnPdf, 'application/pdf'),
      this.storage.put(keys.materialsList, Buffer.from(csv), 'text/csv'),
    ]);

    return this.signedLinks(pattern.id);
  }

  /**
   * Fresh download links for a pattern's most recent export, without
   * regenerating it - the web app calls this when its links are about to
   * expire. 404 if the pattern has never been exported.
   */
  async links(userId: string, patternId: string): Promise<ExportResponse> {
    const pattern = await this.getOwnedPattern(userId, patternId);
    const keys = exportKeys(pattern.id);
    const present = await Promise.all(Object.values(keys).map((key) => this.storage.exists(key)));
    if (present.includes(false)) throw new NotFoundException('This pattern has not been exported');
    return this.signedLinks(pattern.id);
  }

  /** Signed at response time, every time: only the keys are ever stored. */
  private signedLinks(patternId: string): ExportResponse {
    const keys = exportKeys(patternId);
    const svg = this.storage.signUrl(keys.svg);
    const png = this.storage.signUrl(keys.png);
    const pdf = this.storage.signUrl(keys.pdf);
    const pbn = this.storage.signUrl(keys.paintByNumberPdf);
    const csv = this.storage.signUrl(keys.materialsList);
    const expiresAt = Math.min(
      ...[svg, png, pdf, pbn, csv].map((signed) => signed.expiresAt.getTime()),
    );

    return {
      svgUrl: svg.url,
      pngUrl: png.url,
      pdfUrl: pdf.url,
      paintByNumberPdfUrl: pbn.url,
      materialsListUrl: csv.url,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  private async getOwnedPattern(userId: string, patternId: string): Promise<Pattern> {
    const pattern = await this.prisma.pattern.findUnique({
      where: { id: patternId },
      include: { project: true },
    });
    if (!pattern) throw new NotFoundException('Pattern not found');
    if (pattern.project.userId !== userId)
      throw new ForbiddenException('You do not have access to this pattern');

    return toPatternDto(pattern);
  }
}

function exportKeys(patternId: string) {
  const prefix = `exports/${patternId}`;
  return {
    svg: `${prefix}/chart.svg`,
    png: `${prefix}/chart.png`,
    pdf: `${prefix}/chart.pdf`,
    paintByNumberPdf: `${prefix}/paint-by-number.pdf`,
    materialsList: `${prefix}/materials.csv`,
  };
}
