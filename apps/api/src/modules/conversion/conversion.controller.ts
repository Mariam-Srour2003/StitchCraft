import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import {
  ConversionJob,
  ImageAnalysis,
  TextDesign,
  VisionAdvice,
  VisionAdviceStatus,
} from '@hobbygrid/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/types/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ColorSetsService } from '../color-sets/color-sets.service';
import { VisionAdviceError } from '../imaging/ai-provider';
import { ImagingService } from '../imaging/imaging.service';
import { ConversionsService } from './conversion.service';
import { AnalyzeImageDto } from './dto/analyze-image.dto';
import { CreateConversionDto } from './dto/create-conversion.dto';
import { TextDesignDto } from './dto/text-design.dto';
import { TextDesignLimiter } from './text-design-limiter';
import { HEAVY_RATE_LIMIT, RateLimit } from '../../common/rate-limit/route-rate-limit';

const ACCEPTED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

@Controller('conversions')
@UseGuards(JwtAuthGuard)
export class ConversionController {
  constructor(
    private readonly conversions: ConversionsService,
    private readonly imaging: ImagingService,
    private readonly colorSets: ColorSetsService,
    private readonly textDesignLimiter: TextDesignLimiter,
  ) {}

  /**
   * The image advisor. Stateless: nothing is stored, the photo is only read.
   * Declared before `:id` so "analyze" is never taken for a job id.
   */
  @Post('analyze')
  // Runs as people move the converter's sliders, debounced: looser than other heavy routes.
  @RateLimit(120)
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } }),
  )
  async analyze(
    @CurrentUser() user: RequestUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: AnalyzeImageDto,
  ): Promise<ImageAnalysis> {
    checkImage(file);
    // Ownership errors (403/404) must reach the client, so resolve outside the try.
    const colorSet = dto.colorSetId
      ? await this.colorSets.resolveForConversion(user.id, dto.colorSetId, dto.targetType)
      : undefined;
    try {
      return await this.imaging.analyze(file.buffer, dto, colorSet);
    } catch {
      throw new BadRequestException('Could not read that image');
    }
  }

  /** Whether the optional AI second opinion can be asked for (the converter hides the button otherwise). */
  @Get('vision-advice/status')
  async visionAdviceStatus(): Promise<VisionAdviceStatus> {
    return { enabled: await this.imaging.visionAdviceAvailable() };
  }

  /**
   * AI second opinion on a photo. Only when the user asks for it - the photo
   * is sent to an outside model - and only if the AI service has it enabled.
   */
  @Post('vision-advice')
  @RateLimit(HEAVY_RATE_LIMIT)
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } }),
  )
  async visionAdvice(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: AnalyzeImageDto,
  ): Promise<VisionAdvice> {
    checkImage(file);
    try {
      return await this.imaging.visionAdvice(file.buffer, dto);
    } catch (error) {
      if (error instanceof VisionAdviceError) throw new HttpException(error.message, error.status);
      throw new BadRequestException('Could not read that image');
    }
  }

  /** Whether "Describe a design" can be offered (the converter hides it otherwise). */
  @Get('text-design/status')
  async textDesignStatus(): Promise<VisionAdviceStatus> {
    return { enabled: await this.imaging.textDesignAvailable() };
  }

  /**
   * A pixel-art design drawn by the AI from a description. Only when the
   * user asks - the description is sent to an outside model - and only if
   * the AI service has it enabled. Nothing is stored.
   */
  @Post('text-design')
  @RateLimit(HEAVY_RATE_LIMIT)
  async textDesign(
    @CurrentUser() user: RequestUser,
    @Body() dto: TextDesignDto,
  ): Promise<TextDesign> {
    if (!(await this.imaging.textDesignAvailable())) {
      throw new HttpException('AI designs are not set up on this server', 503);
    }
    if (!this.textDesignLimiter.tryTake(user.id)) {
      throw new HttpException(
        'You have asked for a lot of designs this hour. Try again later.',
        429,
      );
    }
    try {
      return await this.imaging.textDesign(dto);
    } catch (error) {
      if (error instanceof VisionAdviceError) throw new HttpException(error.message, error.status);
      throw new HttpException('The AI design could not be used. Please try again.', 502);
    }
  }

  @Post()
  @RateLimit(HEAVY_RATE_LIMIT)
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } }),
  )
  async create(
    @CurrentUser() user: RequestUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: CreateConversionDto,
  ): Promise<{ jobId: string }> {
    checkImage(file);
    return this.conversions.create(user.id, dto, file);
  }

  @Get(':id')
  findOne(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<ConversionJob> {
    return this.conversions.findOne(user.id, id);
  }
}

function checkImage(file: Express.Multer.File | undefined): asserts file is Express.Multer.File {
  if (!file) throw new BadRequestException('An image file is required');
  if (!ACCEPTED_MIME_TYPES.includes(file.mimetype)) {
    throw new BadRequestException(`Unsupported image type: ${file.mimetype}`);
  }
}
