import { craftBoard, craftProfile, craftStitch } from '@hobbygrid/color';
import { InjectQueue } from '@nestjs/bullmq';
import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Queue } from 'bullmq';
import { randomUUID } from 'crypto';

import { ConversionJob, ConversionParams, pegboardSize } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { STORAGE_ADAPTER, StorageAdapter } from '../storage/storage-adapter';
import { toConversionJobDto } from './conversion.mapper';
import { ConversionJobData, CONVERSIONS_QUEUE } from './conversion-job-data';
import { CreateConversionDto } from './dto/create-conversion.dto';

@Injectable()
export class ConversionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
    @InjectQueue(CONVERSIONS_QUEUE) private readonly queue: Queue<ConversionJobData>,
  ) {}

  async create(
    userId: string,
    dto: CreateConversionDto,
    file: { buffer: Buffer; originalname: string; mimetype: string },
  ): Promise<{ jobId: string }> {
    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
    if (!project) throw new NotFoundException('Project not found');
    if (project.userId !== userId)
      throw new ForbiddenException('You do not have access to this project');

    const sourceImageRef = `uploads/${userId}/${randomUUID()}-${file.originalname}`;
    await this.storage.put(sourceImageRef, file.buffer, file.mimetype);

    // A hexagon or round board is one board: its rows follow from its width.
    const board = craftBoard(dto.targetType, dto.boardShape);
    const size = board?.outline
      ? pegboardSize(board.outline, dto.width)
      : { width: dto.width, height: dto.height };
    const params: ConversionParams = {
      sourceImageRef,
      targetType: dto.targetType,
      width: size.width,
      height: size.height,
      colorCount: dto.colorCount,
      useAiBackgroundRemoval: dto.useAiBackgroundRemoval,
      useAiUpscale: dto.useAiUpscale,
      enhance: dto.enhance,
      cleanup: dto.cleanup,
      dither: dto.dither,
      beadCatalogueId:
        craftProfile(dto.targetType).palette === 'beads' ? dto.beadCatalogueId : undefined,
      beadStitch: craftStitch(dto.targetType, dto.beadStitch)?.id,
      boardShape: board?.id,
    };

    const conversionJob = await this.prisma.conversionJob.create({
      data: { userId, status: 'queued', progress: 0, params: params as unknown as object },
    });

    const patternName = file.originalname.replace(/\.[^./]+$/, '') || 'Converted pattern';
    await this.queue.add(
      'convert',
      { conversionJobId: conversionJob.id, projectId: dto.projectId, patternName },
      { jobId: conversionJob.id },
    );

    return { jobId: conversionJob.id };
  }

  async findOne(userId: string, id: string): Promise<ConversionJob> {
    const job = await this.prisma.conversionJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Conversion job not found');
    if (job.userId !== userId) throw new ForbiddenException('You do not have access to this job');
    return toConversionJobDto(job);
  }
}
