import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';

import {
  craftBoard,
  craftProfile,
  craftStitch,
  DEFAULT_BEAD_CATALOGUE_ID,
  defaultBoardPegs,
  findBeadCatalogue,
} from '@hobbygrid/color';
import { ConversionParams, PatternMeta } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { ColorSetsService } from '../color-sets/color-sets.service';
import { ImagingService } from '../imaging/imaging.service';
import { STORAGE_ADAPTER, StorageAdapter } from '../storage/storage-adapter';
import { ConversionsGateway } from './conversion.gateway';
import { tileAndQuiltMeta } from './craft-meta';
import { ConversionJobData, ConversionJobResult, CONVERSIONS_QUEUE } from './conversion-job-data';

@Processor(CONVERSIONS_QUEUE)
export class ConversionsProcessor extends WorkerHost {
  private readonly logger = new Logger(ConversionsProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly imaging: ImagingService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
    private readonly gateway: ConversionsGateway,
    private readonly colorSets: ColorSetsService,
  ) {
    super();
  }

  async process(job: Job<ConversionJobData, ConversionJobResult>): Promise<ConversionJobResult> {
    const { conversionJobId, projectId, patternName } = job.data;
    const conversionJob = await this.prisma.conversionJob.findUniqueOrThrow({
      where: { id: conversionJobId },
    });
    const params = conversionJob.params as unknown as ConversionParams;

    await job.updateProgress(10);
    const imageBuffer = await this.storage.get(params.sourceImageRef);

    // Checked again here: the set may have been deleted since the job was queued.
    const colorSet = params.colorSetId
      ? await this.colorSets.resolveForConversion(
          conversionJob.userId,
          params.colorSetId,
          params.targetType,
        )
      : undefined;

    await job.updateProgress(25);
    const { palette, grid, cleanup } = await this.imaging.convertImageToGrid(imageBuffer, {
      width: params.width,
      height: params.height,
      colorCount: params.colorCount,
      useAiBackgroundRemoval: params.useAiBackgroundRemoval,
      useAiUpscale: params.useAiUpscale,
      enhance: params.enhance,
      cleanup: params.cleanup,
      dither: params.dither,
      beadCatalogueId: params.beadCatalogueId,
      colorSet,
      beadStitch: params.beadStitch,
      boardShape: params.boardShape,
      targetType: params.targetType,
      pixelArt: params.pixelArt,
      subjectWeighting: params.subjectWeighting,
      filetThreshold: params.filetThreshold,
      mosaicMaterial: params.mosaicMaterial,
    });

    await job.updateProgress(85);
    const pattern = await this.prisma.pattern.create({
      data: {
        projectId,
        name: patternName,
        type: params.targetType,
        width: params.width,
        height: params.height,
        palette: palette as unknown as object[],
        grid: grid as unknown as object,
        meta: {
          createdFrom: 'conversion',
          sourceConversionJobId: conversionJobId,
          ...(cleanup ? { conversionCleanup: { ...cleanup } } : {}),
          ...beadMeta(params),
          ...gaugeMeta(params),
          ...stitchMeta(params),
          ...tileAndQuiltMeta(params),
        },
      },
    });

    await job.updateProgress(100);
    return { patternId: pattern.id };
  }

  @OnWorkerEvent('active')
  async onActive(job: Job<ConversionJobData>): Promise<void> {
    await this.prisma.conversionJob.update({
      where: { id: job.data.conversionJobId },
      data: { status: 'processing' },
    });
    this.gateway.emit(job.data.conversionJobId, {
      jobId: job.data.conversionJobId,
      status: 'processing',
      progress: 0,
    });
  }

  @OnWorkerEvent('progress')
  async onProgress(job: Job<ConversionJobData>, progress: number | object): Promise<void> {
    const value = typeof progress === 'number' ? progress : 0;
    await this.prisma.conversionJob.update({
      where: { id: job.data.conversionJobId },
      data: { progress: value },
    });
    this.gateway.emit(job.data.conversionJobId, {
      jobId: job.data.conversionJobId,
      status: 'processing',
      progress: value,
    });
  }

  @OnWorkerEvent('completed')
  async onCompleted(job: Job<ConversionJobData>, result: ConversionJobResult): Promise<void> {
    await this.prisma.conversionJob.update({
      where: { id: job.data.conversionJobId },
      data: { status: 'completed', progress: 100, resultPatternId: result.patternId },
    });
    this.gateway.emit(job.data.conversionJobId, {
      jobId: job.data.conversionJobId,
      status: 'completed',
      progress: 100,
      resultPatternId: result.patternId,
    });
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<ConversionJobData> | undefined, error: Error): Promise<void> {
    if (!job) {
      this.logger.error(`Conversion job failed before job data was available: ${error.message}`);
      return;
    }
    await this.prisma.conversionJob.update({
      where: { id: job.data.conversionJobId },
      data: { status: 'failed', error: error.message },
    });
    this.gateway.emit(job.data.conversionJobId, {
      jobId: job.data.conversionJobId,
      status: 'failed',
      progress: typeof job.progress === 'number' ? job.progress : 0,
      error: error.message,
    });
  }
}

/**
 * Fuse-bead patterns remember their bead line and pegboard: a square
 * board's size, or a hexagon/round board's shape and pegs across.
 */
export function beadMeta(
  params: ConversionParams,
): Pick<PatternMeta, 'beadCatalogueId' | 'boardPegs' | 'boardShape'> {
  if (craftProfile(params.targetType).palette !== 'beads') return {};
  const catalogue =
    findBeadCatalogue(params.beadCatalogueId ?? DEFAULT_BEAD_CATALOGUE_ID) ??
    findBeadCatalogue(DEFAULT_BEAD_CATALOGUE_ID);
  if (!catalogue) return {};
  const board = craftBoard(params.targetType, params.boardShape);
  if (board?.outline) {
    return { beadCatalogueId: catalogue.id, boardPegs: params.width, boardShape: board.id };
  }
  return { beadCatalogueId: catalogue.id, boardPegs: defaultBoardPegs(catalogue.beadSizeMm) };
}

/** Knitting and crochet patterns remember the gauge they were sized for (the craft's default when unset). */
export function gaugeMeta(
  params: Pick<ConversionParams, 'targetType' | 'stitchGauge' | 'rowGauge'>,
): Pick<PatternMeta, 'stitchGauge' | 'rowGauge' | 'knitMethod'> {
  const fallback = craftProfile(params.targetType).defaultGauge;
  if (craftProfile(params.targetType).sizing !== 'gauge' || !fallback) return {};
  return {
    stitchGauge: params.stitchGauge ?? fallback.stitches,
    rowGauge: params.rowGauge ?? fallback.rows,
    knitMethod: 'flat',
  };
}

/** Bead-weaving patterns remember their stitch (peyote or brick). */
function stitchMeta(params: ConversionParams): Pick<PatternMeta, 'beadStitch'> {
  const stitch = craftStitch(params.targetType, params.beadStitch);
  return stitch ? { beadStitch: stitch.id } : {};
}
