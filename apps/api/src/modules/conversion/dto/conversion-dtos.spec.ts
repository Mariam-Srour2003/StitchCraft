import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { AnalyzeImageDto } from './analyze-image.dto';
import { CreateConversionDto } from './create-conversion.dto';

/** The app's global pipe (main.ts): unknown fields are rejected, strings coerced. */
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

/** Multipart form fields arrive as strings. */
const fields = (extra: Record<string, string> = {}) => ({
  targetType: 'fuse_bead',
  width: '16',
  height: '16',
  colorCount: '12',
  ...extra,
});

describe.each([
  ['CreateConversionDto', CreateConversionDto, { projectId: 'proj-1' }],
  ['AnalyzeImageDto', AnalyzeImageDto, {}],
] as const)('%s', (_name, metatype, base) => {
  const validate = (extra: Record<string, string>) =>
    pipe.transform({ ...base, ...fields(extra) }, { type: 'body', metatype });

  it('accepts pixelArt from a form field and turns it into a boolean', async () => {
    await expect(validate({ pixelArt: 'true' })).resolves.toMatchObject({ pixelArt: true });
    await expect(validate({ pixelArt: 'false' })).resolves.toMatchObject({ pixelArt: false });
  });

  it('leaves pixelArt out when it is not sent', async () => {
    const dto = await validate({});
    expect(dto.pixelArt).toBeUndefined();
    expect(dto.width).toBe(16);
  });

  it('still rejects fields it does not know', async () => {
    await expect(validate({ pixelArtt: 'true' })).rejects.toBeInstanceOf(BadRequestException);
  });
});
