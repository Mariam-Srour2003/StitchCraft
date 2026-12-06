export const STORAGE_ADAPTER = Symbol('STORAGE_ADAPTER');

/** A download link for one stored object, valid until `expiresAt`. */
export interface SignedUrl {
  url: string;
  expiresAt: Date;
}

/** One stored object, as `list` reports it. */
export interface StoredObject {
  key: string;
  lastModified: Date;
}

/**
 * Pluggable file storage. `LocalStorageAdapter` backs local dev (see
 * docker-compose.yml); a production deployment swaps in an S3-compatible
 * adapter implementing the same interface without touching callers.
 *
 * Stored files are private. Persist keys, never URLs: call `signUrl` each
 * time a response hands a file to the client, so every link is fresh and
 * expires (an S3 adapter would return a presigned URL here).
 *
 * Keys are `/`-separated relative paths. A "folder" is just a key prefix:
 * `deleteFolder('exports/p1')` and `list('exports/p1')` cover every key
 * starting with `exports/p1/` (S3: ListObjectsV2 / DeleteObjects on that prefix).
 */
export interface StorageAdapter {
  /** Persists a file and returns its storage key (not a public URL). */
  put(key: string, data: Buffer, contentType: string): Promise<string>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  /**
   * Deletes one object. Deleting a key that does not exist is not an error;
   * an invalid key (one `put` would refuse) is.
   */
  delete(key: string): Promise<void>;
  /**
   * Deletes every object under `folder/`. A folder with nothing in it is not
   * an error; an invalid or empty folder (which would mean "everything") is.
   */
  deleteFolder(folder: string): Promise<void>;
  /** Every object under `folder/`, at any depth. Empty if there are none. */
  list(folder: string): Promise<StoredObject[]>;
  /** How long `signUrl` links last when no lifetime is given. */
  readonly defaultUrlTtlSeconds: number;
  /** A link the client can use to download this object until it expires. */
  signUrl(key: string, ttlSeconds?: number): SignedUrl;
}
