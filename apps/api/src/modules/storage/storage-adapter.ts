export const STORAGE_ADAPTER = Symbol('STORAGE_ADAPTER');

/** A download link for one stored object, valid until `expiresAt`. */
export interface SignedUrl {
  url: string;
  expiresAt: Date;
}

/**
 * Pluggable file storage. `LocalStorageAdapter` backs local dev (see
 * docker-compose.yml); a production deployment swaps in an S3-compatible
 * adapter implementing the same interface without touching callers.
 *
 * Stored files are private. Persist keys, never URLs: call `signUrl` each
 * time a response hands a file to the client, so every link is fresh and
 * expires (an S3 adapter would return a presigned URL here).
 */
export interface StorageAdapter {
  /** Persists a file and returns its storage key (not a public URL). */
  put(key: string, data: Buffer, contentType: string): Promise<string>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  delete(key: string): Promise<void>;
  /** How long `signUrl` links last when no lifetime is given. */
  readonly defaultUrlTtlSeconds: number;
  /** A link the client can use to download this object until it expires. */
  signUrl(key: string, ttlSeconds?: number): SignedUrl;
}
