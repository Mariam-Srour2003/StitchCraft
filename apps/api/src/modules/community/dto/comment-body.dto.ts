import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

import type { CreateCommentDto as Shape } from '@hobbygrid/types';
import { COMMENT_MAX_LENGTH } from '@hobbygrid/types';

/**
 * Body of a new or edited comment. Trimmed before validation; the service
 * normalizes and checks it again (normalizeCommentBody), and the database has
 * a CHECK constraint as a last line.
 */
export class CommentBodyDto implements Shape {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1, { message: 'Write something first' })
  @MaxLength(COMMENT_MAX_LENGTH, {
    message: `Comments can be at most ${COMMENT_MAX_LENGTH} characters`,
  })
  body!: string;
}
