import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';

import { ExportResponse, Pattern } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { toPatternDto } from '../patterns/patterns.mapper';
import { STORAGE_ADAPTER, StorageAdapter } from '../storage/storage-adapter';
import { buildChartPdf } from './build-chart-pdf';
import { buildChartSvg } from './build-chart-svg';
import { buildEmbroideryFiles } from './build-embroidery';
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

    const prefix = `exports/${pattern.id}`;
    const [svgKey, pngKey, pdfKey, pbnKey, csvKey] = await Promise.all([
      this.storage.put(`${prefix}/chart.svg`, Buffer.from(svg), 'image/svg+xml'),
      this.storage.put(`${prefix}/chart.png`, png, 'image/png'),
      this.storage.put(`${prefix}/chart.pdf`, pdf, 'application/pdf'),
      this.storage.put(`${prefix}/paint-by-number.pdf`, pbnPdf, 'application/pdf'),
      this.storage.put(`${prefix}/materials.csv`, Buffer.from(csv), 'text/csv'),
    ]);

    const result: ExportResponse = {
      svgUrl: this.storage.urlFor(svgKey),
      pngUrl: this.storage.urlFor(pngKey),
      pdfUrl: this.storage.urlFor(pdfKey),
      paintByNumberPdfUrl: this.storage.urlFor(pbnKey),
      materialsListUrl: this.storage.urlFor(csvKey),
    };

    const embroidery = buildEmbroideryFiles(pattern);
    if (embroidery) {
      const [dstKey, expKey, listKey] = await Promise.all([
        this.storage.put(`${prefix}/embroidery.dst`, embroidery.dst, 'application/octet-stream'),
        this.storage.put(`${prefix}/embroidery.exp`, embroidery.exp, 'application/octet-stream'),
        this.storage.put(
          `${prefix}/embroidery-threads.txt`,
          Buffer.from(embroidery.threadList),
          'text/plain; charset=utf-8',
        ),
      ]);
      result.embroidery = {
        dstUrl: this.storage.urlFor(dstKey),
        expUrl: this.storage.urlFor(expKey),
        threadListUrl: this.storage.urlFor(listKey),
      };
    }
    return result;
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
