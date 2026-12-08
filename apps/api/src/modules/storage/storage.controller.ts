import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { createReadStream, promises as fs } from 'fs';
import * as path from 'path';

import { LocalStorageAdapter } from './local-storage.adapter';
import { unixNow } from './storage-url-signer';

/** Types served inline (viewable in a browser tab). Anything else is a download. */
const INLINE_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

/**
 * Always downloaded, never rendered: SVG can carry script, and CSV opens
 * better in a spreadsheet. Unknown extensions (an upload named `x.html`) get
 * application/octet-stream, so nothing stored is ever rendered as HTML.
 */
const ATTACHMENT_TYPES: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.csv': 'text/csv; charset=utf-8',
};

/**
 * Serves LocalStorageAdapter's files at GET /api/storage/<key>, but only
 * through a valid signed link (see StorageUrlSigner). There is deliberately
 * no auth guard: links are opened by plain <a href> navigation, which cannot
 * send the JWT; the signature is the credential.
 *
 * Every bad link - no signature, wrong signature, expired, or a path outside
 * the storage root - gets the same 403, so a guessed URL does not reveal
 * whether a file exists.
 */
@Controller('storage')
export class StorageController {
  constructor(private readonly storage: LocalStorageAdapter) {}

  @Get('*')
  async serve(
    @Param('0') key: string,
    @Query('expires') expires: unknown,
    @Query('sig') sig: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const now = unixNow();
    const filePath = this.storage.signedFilePath(key, expires, sig, now);
    if (!filePath) throw new ForbiddenException('This link is invalid or has expired');

    let size: number;
    try {
      const stat = await fs.stat(filePath);
      if (!stat.isFile()) throw new Error('not a file');
      size = stat.size;
    } catch {
      // Only someone holding a valid link for this key gets here.
      throw new NotFoundException('File not found');
    }

    const ext = path.extname(filePath).toLowerCase();
    const inlineType = INLINE_TYPES[ext];
    const contentType = inlineType ?? ATTACHMENT_TYPES[ext] ?? 'application/octet-stream';
    const remaining = Math.max(0, Number(expires) - now);

    res.set({
      'Content-Type': contentType,
      'Content-Length': String(size),
      'Content-Disposition': contentDisposition(
        inlineType ? 'inline' : 'attachment',
        path.basename(filePath),
      ),
      'Cache-Control': `private, max-age=${remaining}`,
      'X-Content-Type-Options': 'nosniff',
      // Belt and braces in case a file is ever rendered anyway.
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'Referrer-Policy': 'no-referrer',
    });
    return new StreamableFile(createReadStream(filePath));
  }
}

/** RFC 6266 header with an ASCII fallback and the exact UTF-8 name. */
function contentDisposition(type: 'inline' | 'attachment', filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
