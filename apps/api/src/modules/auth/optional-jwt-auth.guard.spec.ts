import type { ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import { OptionalJwtAuthGuard } from './optional-jwt-auth.guard';

const context = (headers: Record<string, string>) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  }) as unknown as ExecutionContext;

describe('OptionalJwtAuthGuard', () => {
  afterEach(() => jest.restoreAllMocks());

  it('lets requests without a token through anonymously', async () => {
    const parent = jest.spyOn(AuthGuard('jwt').prototype, 'canActivate');
    expect(await new OptionalJwtAuthGuard().canActivate(context({}))).toBe(true);
    expect(parent).not.toHaveBeenCalled();
  });

  it('checks a token when one is sent, so an expired one still gets a 401', async () => {
    const parent = jest
      .spyOn(AuthGuard('jwt').prototype, 'canActivate')
      .mockResolvedValue(true as never);
    await new OptionalJwtAuthGuard().canActivate(context({ authorization: 'Bearer abc' }));
    expect(parent).toHaveBeenCalled();
  });
});
