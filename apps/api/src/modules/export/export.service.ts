import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import sharp from 'sharp';

import { craftProfile } from '@hobbygrid/color';
import { BoardPaper, ExportResponse, Pattern } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { toPatternDto } from '../patterns/patterns.mapper';
import { STORAGE_ADAPTER, StorageAdapter } from '../storage/storage-adapter';
import { buildBoardPagesPdf } from './build-board-pages-pdf';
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

    const prefix = `exports/${pattern.id}`;
    const [svgKey, pngKey, pdfKey, pbnKey, csvKey] = await Promise.all([
      this.storage.put(`${prefix}/chart.svg`, Buffer.from(svg), 'image/svg+xml'),
      this.storage.put(`${prefix}/chart.png`, png, 'image/png'),
      this.storage.put(`${prefix}/chart.pdf`, pdf, 'application/pdf'),
      this.storage.put(`${prefix}/paint-by-number.pdf`, pbnPdf, 'application/pdf'),
      this.storage.put(`${prefix}/materials.csv`, Buffer.from(csv), 'text/csv'),
    ]);

    return {
      svgUrl: this.storage.urlFor(svgKey),
      pngUrl: this.storage.urlFor(pngKey),
      pdfUrl: this.storage.urlFor(pdfKey),
      paintByNumberPdfUrl: this.storage.urlFor(pbnKey),
      materialsListUrl: this.storage.urlFor(csvKey),
    };
  }

  /**
   * One real-size page per pegboard, for crafts built on pegboards (fuse
   * beads). Generated on request rather than stored with the other exports:
   * it depends on the paper the person prints on, and most crafts don't
   * have it at all.
   */
  async boardPages(
    userId: string,
    patternId: string,
    paper: BoardPaper,
  ): Promise<{ filename: string; pdf: Buffer }> {
    const pattern = await this.getOwnedPattern(userId, patternId);
    if (!craftProfile(pattern.type).boardGuides) {
      throw new BadRequestException('Board pages are only available for pegboard crafts');
    }
    const pdf = await buildBoardPagesPdf(pattern, { paper });
    return { filename: `${fileSlug(pattern.name)}-boards-${paper}.pdf`, pdf };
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

/** A safe ASCII file name stem from a pattern name ("Sunny Day!" -> "sunny-day"). */
function fileSlug(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'pattern';
}
