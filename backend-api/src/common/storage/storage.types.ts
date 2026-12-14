import { Readable } from 'stream';

export interface StoredFile {
  key: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}

export interface UploadOptions {
  folder: string;
  allowedMimeTypes?: readonly string[];
  maxSizeBytes?: number;
}

export interface StorageDriver {
  put(key: string, buffer: Buffer, mimeType: string): Promise<void>;
  createReadUrl(key: string, expiresInSeconds?: number): Promise<string>;
  remove(key: string): Promise<void>;
  readStream(key: string): Promise<Readable>;
}
