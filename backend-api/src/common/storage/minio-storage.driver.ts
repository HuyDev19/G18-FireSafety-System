import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Readable } from 'stream';
import { Client } from 'minio';
import { StorageDriver } from './storage.types';

const DEFAULT_REGION = 'us-east-1';

@Injectable()
export class MinioStorageDriver implements StorageDriver, OnModuleInit {
  private readonly client: Client;
  private readonly presignClient: Client;
  private readonly bucket: string;

  constructor(private readonly configService: ConfigService) {
    const endPoint = this.configService.get<string>('MINIO_ENDPOINT') ?? 'localhost';
    const port = Number.parseInt(this.configService.get<string>('MINIO_PORT') ?? '9000', 10);
    const useSSL = this.configService.get<string>('MINIO_USE_SSL')?.toLowerCase() === 'true';
    const accessKey = this.configService.get<string>('MINIO_ACCESS_KEY') ?? '';
    const secretKey = this.configService.get<string>('MINIO_SECRET_KEY') ?? '';
    this.bucket = this.configService.get<string>('MINIO_BUCKET_NAME') ?? 'pccc-documents';

    this.client = new Client({
      endPoint,
      port,
      useSSL,
      accessKey,
      secretKey,
    });

    const publicUrl =
      this.configService.get<string>('MINIO_PUBLIC_URL') ?? 'http://localhost:9000';
    const parsed = new URL(publicUrl);
    const portStr = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
    const publicPort = Number.parseInt(portStr, 10);

    this.presignClient = new Client({
      endPoint: parsed.hostname,
      port: publicPort,
      useSSL: parsed.protocol === 'https:',
      accessKey,
      secretKey,
      region: DEFAULT_REGION,
    });
  }

  async onModuleInit(): Promise<void> {
    if ((this.configService.get<string>('STORAGE_DRIVER') ?? 'local') !== 'minio') {
      return;
    }
    try {
      const exists = await this.client.bucketExists(this.bucket);
      if (!exists) {
        await this.client.makeBucket(this.bucket, DEFAULT_REGION);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      Logger.warn(`Không thể kiểm tra/tạo bucket MinIO ${this.bucket}: ${message}`);
    }
  }

  async put(key: string, buffer: Buffer, mimeType: string): Promise<void> {
    await this.client.putObject(this.bucket, key, buffer, buffer.length, {
      'Content-Type': mimeType,
    });
  }

  async createReadUrl(key: string, expiresInSeconds = 300): Promise<string> {
    return this.presignClient.presignedGetObject(this.bucket, key, expiresInSeconds);
  }

  async remove(key: string): Promise<void> {
    await this.client.removeObject(this.bucket, key);
  }

  async readStream(key: string): Promise<Readable> {
    return this.client.getObject(this.bucket, key);
  }
}
