import {
  COMMENT_EDIT_WINDOW_MS,
  COMMENT_MAX_LENGTH,
  normalizeCommentBody,
  withinCommentEditWindow,
} from './community.dto';

describe('normalizeCommentBody', () => {
  it('trims and normalises line endings', () => {
    expect(normalizeCommentBody('  hi\r\nthere\r ')).toBe('hi\nthere');
  });

  it('rejects empty, blank and NUL-containing text', () => {
    expect(normalizeCommentBody('')).toBeNull();
    expect(normalizeCommentBody(' \n\t ')).toBeNull();
    expect(normalizeCommentBody('a\u0000b')).toBeNull();
  });

  it('allows up to the maximum in characters, not UTF-16 units', () => {
    expect(normalizeCommentBody('x'.repeat(COMMENT_MAX_LENGTH))).not.toBeNull();
    expect(normalizeCommentBody('x'.repeat(COMMENT_MAX_LENGTH + 1))).toBeNull();
    expect(normalizeCommentBody('🧵'.repeat(COMMENT_MAX_LENGTH))).not.toBeNull();
    expect(normalizeCommentBody('🧵'.repeat(COMMENT_MAX_LENGTH + 1))).toBeNull();
  });

  it('keeps markup as plain text', () => {
    expect(normalizeCommentBody('<script>alert(1)</script>')).toBe('<script>alert(1)</script>');
  });
});

describe('withinCommentEditWindow', () => {
  it('is true up to 15 minutes after posting', () => {
    const at = '2026-12-10T12:00:00.000Z';
    const t = Date.parse(at);
    expect(withinCommentEditWindow(at, t)).toBe(true);
    expect(withinCommentEditWindow(at, t + COMMENT_EDIT_WINDOW_MS)).toBe(true);
    expect(withinCommentEditWindow(at, t + COMMENT_EDIT_WINDOW_MS + 1)).toBe(false);
    expect(COMMENT_EDIT_WINDOW_MS).toBe(15 * 60 * 1000);
  });
});
