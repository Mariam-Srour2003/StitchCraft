import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import {
  AnalyzeImageParams,
  ConversionJob,
  ImageAnalysis,
  VisionAdvice,
  VisionAdviceStatus,
  TextDesign,
  TextDesignParams,
} from '@hobbygrid/types';

import { ApiClient } from '@app/core/api/api-client.service';

/** Conversion settings: the analysis ones, plus the sizes a mosaic or pixel quilt remembers. */
export type CreateConversionParams = AnalyzeImageParams & {
  tileSizeMm?: number;
  groutMm?: number;
  quiltSquareIn?: number;
  /** Building-brick mosaics: studs along one side of the baseplate. */
  baseplateStuds?: number;
};

@Injectable({ providedIn: 'root' })
export class ConversionsApiService {
  private readonly api = inject(ApiClient);

  create(
    projectId: string,
    file: Blob,
    params: CreateConversionParams,
    fileName = file instanceof File ? file.name : 'photo.jpg',
  ): Observable<{ jobId: string }> {
    const formData = imageForm(file, fileName, params);
    formData.append('projectId', projectId);
    if (params.tileSizeMm !== undefined) formData.append('tileSizeMm', String(params.tileSizeMm));
    if (params.groutMm !== undefined) formData.append('groutMm', String(params.groutMm));
    if (params.quiltSquareIn !== undefined)
      formData.append('quiltSquareIn', String(params.quiltSquareIn));
    if (params.baseplateStuds !== undefined)
      formData.append('baseplateStuds', String(params.baseplateStuds));
    // HttpClient sets the multipart Content-Type (with boundary) automatically for a FormData body.
    return this.api.post<{ jobId: string }>('/conversions', formData);
  }

  /** The image advisor: how well this photo will stitch with these settings. */
  analyze(file: Blob, params: AnalyzeImageParams): Observable<ImageAnalysis> {
    return this.api.post<ImageAnalysis>(
      '/conversions/analyze',
      imageForm(file, file instanceof File ? file.name : 'photo.jpg', params),
    );
  }

  /** Whether the optional AI second opinion is switched on for this server. */
  visionAdviceStatus(): Observable<VisionAdviceStatus> {
    return this.api.get<VisionAdviceStatus>('/conversions/vision-advice/status');
  }

  /** AI second opinion on a photo - sends the photo to an outside model, so only on request. */
  visionAdvice(file: Blob, params: AnalyzeImageParams): Observable<VisionAdvice> {
    return this.api.post<VisionAdvice>(
      '/conversions/vision-advice',
      imageForm(file, file instanceof File ? file.name : 'photo.jpg', params),
    );
  }

  /** Whether "Describe a design" is switched on for this server. */
  textDesignStatus(): Observable<VisionAdviceStatus> {
    return this.api.get<VisionAdviceStatus>('/conversions/text-design/status');
  }

  /** A design drawn by the AI from a description - sends the text to an outside model, so only on request. */
  textDesign(params: TextDesignParams): Observable<TextDesign> {
    return this.api.post<TextDesign>('/conversions/text-design', params);
  }

  get(id: string): Observable<ConversionJob> {
    return this.api.get<ConversionJob>(`/conversions/${id}`);
  }
}

function imageForm(file: Blob, fileName: string, params: AnalyzeImageParams): FormData {
  const formData = new FormData();
  formData.append('file', file, fileName);
  formData.append('targetType', params.targetType);
  formData.append('width', String(params.width));
  formData.append('height', String(params.height));
  formData.append('colorCount', String(params.colorCount));
  if (params.language !== undefined) formData.append('language', params.language);
  if (params.enhance !== undefined) formData.append('enhance', String(params.enhance));
  if (params.cleanup !== undefined) formData.append('cleanup', String(params.cleanup));
  if (params.dither !== undefined) formData.append('dither', params.dither);
  if (params.beadCatalogueId !== undefined) {
    formData.append('beadCatalogueId', params.beadCatalogueId);
  }
  if (params.pixelArt !== undefined) formData.append('pixelArt', String(params.pixelArt));
  if (params.subjectWeighting !== undefined) {
    formData.append('subjectWeighting', String(params.subjectWeighting));
  }
  if (params.stitchGauge !== undefined) formData.append('stitchGauge', String(params.stitchGauge));
  if (params.rowGauge !== undefined) formData.append('rowGauge', String(params.rowGauge));
  if (params.colorSetId) formData.append('colorSetId', params.colorSetId);
  if (params.beadStitch !== undefined) formData.append('beadStitch', params.beadStitch);
  if (params.filetThreshold !== undefined) {
    formData.append('filetThreshold', String(params.filetThreshold));
  }
  if (params.boardShape !== undefined) formData.append('boardShape', params.boardShape);
  if (params.mosaicMaterial !== undefined) formData.append('mosaicMaterial', params.mosaicMaterial);
  return formData;
}
