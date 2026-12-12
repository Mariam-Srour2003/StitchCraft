import { GUARDS_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { COMMENT_MAX_LENGTH } from '@hobbygrid/types';

import { PublicLookupRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';
import {
  CommentsController,
  PatternCommunityController,
  PatternLikersController,
} from './community.controller';
import { CommentBodyDto } from './dto/comment-body.dto';
import { ReportCommentDto } from './dto/report-comment.dto';

const guardsOf = (target: object) => Reflect.getMetadata(GUARDS_METADATA, target) ?? [];
const method = (controller: { prototype: object }, name: string) =>
  (controller.prototype as Record<string, object>)[name];

describe('community routes', () => {
  it('rate limit the public pattern routes per IP', () => {
    expect(guardsOf(PatternCommunityController)).toEqual([PublicLookupRateLimitGuard]);
  });

  it('need a signed-in user to like, unlike, read the like state or comment', () => {
    for (const name of ['likeState', 'like', 'unlike', 'comment']) {
      expect(guardsOf(method(PatternCommunityController, name))).toEqual([JwtAuthGuard]);
    }
  });

  it('let anyone read comments, signed in or not', () => {
    expect(guardsOf(method(PatternCommunityController, 'comments'))).toEqual([
      OptionalJwtAuthGuard,
    ]);
  });

  it('need a signed-in user to edit, delete or report a comment, and to list likers', () => {
    expect(guardsOf(CommentsController)).toEqual([JwtAuthGuard]);
    expect(guardsOf(PatternLikersController)).toEqual([JwtAuthGuard]);
  });
});

describe('CommentBodyDto', () => {
  const check = async (body: unknown) => {
    const dto = plainToInstance(CommentBodyDto, { body });
    return { dto, errors: await validate(dto) };
  };

  it('trims the text before checking it', async () => {
    const { dto, errors } = await check('  hello \n');
    expect(errors).toHaveLength(0);
    expect(dto.body).toBe('hello');
  });

  it.each([
    ['empty', ''],
    ['blank', '   \n '],
    ['too long', 'x'.repeat(COMMENT_MAX_LENGTH + 1)],
    ['not a string', 42],
    ['missing', undefined],
  ])('rejects a body that is %s', async (_name, body) => {
    expect((await check(body)).errors).not.toHaveLength(0);
  });

  it('accepts exactly the maximum length, counting emoji as one character', async () => {
    expect((await check('🧵'.repeat(COMMENT_MAX_LENGTH))).errors).toHaveLength(0);
  });
});

describe('ReportCommentDto', () => {
  it('takes the pattern report reasons only', async () => {
    expect(await validate(plainToInstance(ReportCommentDto, { reason: 'spam' }))).toHaveLength(0);
    expect(
      await validate(plainToInstance(ReportCommentDto, { reason: 'boring' })),
    ).not.toHaveLength(0);
  });
});
