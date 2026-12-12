import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateExportDto } from './create-export.dto';

async function errorsFor(body: object): Promise<string[]> {
  const errors = await validate(plainToInstance(CreateExportDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

describe('CreateExportDto', () => {
  it('accepts an empty body (paper defaults later)', async () => {
    expect(await errorsFor({})).toEqual([]);
  });

  it.each(['a4', 'letter'])('accepts paper=%s', async (paper) => {
    expect(await errorsFor({ paper })).toEqual([]);
  });

  it.each(['A4', 'a3', 'legal', '', 4])('rejects paper=%p', async (paper) => {
    expect(await errorsFor({ paper })).toEqual(['paper']);
  });

  it('rejects unknown fields', async () => {
    expect(await errorsFor({ paper: 'a4', colour: true })).toEqual(['colour']);
  });
});
