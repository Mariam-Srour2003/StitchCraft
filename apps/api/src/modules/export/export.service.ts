import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import sharp from 'sharp';

import { craftLattice, craftProfile } from '@hobbygrid/color';
import {
  BoardPaper,
  ExportRequest,
  ExportResponse,
  hasLatticeOutline,
  Pattern,
} from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { toPatternDto } from '../patterns/patterns.mapper';
import { STORAGE_ADAPTER, StorageAdapter } from '../storage/storage-adapter';
import { embroideryExportKeys, exportFolder, exportKeys } from '../storage/storage-keys';
import { buildBoardPagesPdf } from './build-board-pages-pdf';
import { buildChartPdf } from './build-chart-pdf';
import { buildChartSvg } from './build-chart-svg';
import { buildEmbroideryFiles } from './build-embroidery';
import { buildMaterialsListCsv } from './build-materials-list';
import { buildPaintByNumberPdf } from './build-paint-by-number-pdf';

@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
  ) {}

  async generate(
    userId: string,
    patternId: string,
    options: ExportRequest = {},
  ): Promise<ExportResponse> {
    const pattern = await this.getOwnedPattern(userId, patternId);

    const svg = buildChartSvg(pattern);
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    const pdf = await buildChartPdf(pattern, { paper: options.paper ?? 'a4' });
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

    const embroidery = buildEmbroideryFiles(pattern);
    if (embroidery) {
      const embroideryKeys = embroideryExportKeys(pattern.id);
      await Promise.all([
        this.storage.put(embroideryKeys.dst, embroidery.dst, 'application/octet-stream'),
        this.storage.put(embroideryKeys.exp, embroidery.exp, 'application/octet-stream'),
        this.storage.put(
          embroideryKeys.threadList,
          Buffer.from(embroidery.threadList),
          'text/plain; charset=utf-8',
        ),
      ]);
    }
    await this.removeStaleExportFiles(pattern.id, embroidery !== null);

    return this.signedLinks(pattern.id, embroidery !== null);
  }

  /**
   * Only the latest export is kept: regenerating overwrites the same keys,
   * and this deletes anything else left in the pattern's export folder (e.g.
   * a file an older version of the export wrote). Failures are logged, not
   * thrown - the new export is already in place.
   */
  private async removeStaleExportFiles(patternId: string, embroidery: boolean): Promise<void> {
    const current = new Set([
      ...Object.values(exportKeys(patternId)),
      ...(embroidery ? Object.values(embroideryExportKeys(patternId)) : []),
    ]);
    try {
      const stored = await this.storage.list(exportFolder(patternId));
      for (const file of stored) {
        if (!current.has(file.key)) await this.storage.delete(file.key);
      }
    } catch (err) {
      this.logger.error(
        `Could not remove old export files of pattern ${patternId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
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
    const embroidery = await this.storage.exists(embroideryExportKeys(pattern.id).dst);
    return this.signedLinks(pattern.id, embroidery);
  }

  /** Signed at response time, every time: only the keys are ever stored. */
  private signedLinks(patternId: string, embroidery: boolean): ExportResponse {
    const keys = exportKeys(patternId);
    const svg = this.storage.signUrl(keys.svg);
    const png = this.storage.signUrl(keys.png);
    const pdf = this.storage.signUrl(keys.pdf);
    const pbn = this.storage.signUrl(keys.paintByNumberPdf);
    const csv = this.storage.signUrl(keys.materialsList);
    const embroideryKeys = embroideryExportKeys(patternId);
    const embroideryLinks = embroidery
      ? {
          dst: this.storage.signUrl(embroideryKeys.dst),
          exp: this.storage.signUrl(embroideryKeys.exp),
          threadList: this.storage.signUrl(embroideryKeys.threadList),
        }
      : null;
    const expiresAt = Math.min(
      ...[svg, png, pdf, pbn, csv, ...Object.values(embroideryLinks ?? {})].map((signed) =>
        signed.expiresAt.getTime(),
      ),
    );

    return {
      svgUrl: svg.url,
      pngUrl: png.url,
      pdfUrl: pdf.url,
      paintByNumberPdfUrl: pbn.url,
      materialsListUrl: csv.url,
      expiresAt: new Date(expiresAt).toISOString(),
      ...(embroideryLinks
        ? {
            embroidery: {
              dstUrl: embroideryLinks.dst.url,
              expUrl: embroideryLinks.exp.url,
              threadListUrl: embroideryLinks.threadList.url,
            },
          }
        : {}),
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
    if (craftProfile(pattern.type).boardGuides !== 'pegboard') {
      throw new BadRequestException('Board pages are only available for pegboard crafts');
    }
    // One hexagon or round board (#42): its chart PDF has the actual-size page.
    if (hasLatticeOutline(craftLattice(pattern.type, pattern.meta))) {
      throw new BadRequestException('Board pages are only available for square pegboards');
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
