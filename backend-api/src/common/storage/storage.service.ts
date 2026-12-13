import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LocalStorageDriver } from './local-storage.driver';
import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  STORAGE_URL_TTL_SECONDS,
} from './storage.constants';
import { detectFileType } from './file-signature';
import { MinioStorageDriver } from './minio-storage.driver';
import { StoredFile, StorageDriver, UploadOptions } from './storage.types';

const FOLDER_REGEX = /^[a-z0-9_-]+(\/[a-z0-9_-]+)*$/;

const MIME_LABELS: Record<string, string> = {
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'application/pdf': 'PDF',
};

const DEFAULT_MESSAGE = 'Chỉ chấp nhận tệp JPG, PNG hoặc PDF';

const MIME_MISMATCH_MESSAGE = 'Nội dung tệp không khớp với định dạng khai báo';

function buildAllowedMessage(allowedMimeTypes: readonly string[]): string {
  const labels = allowedMimeTypes.map((mime) => MIME_LABELS[mime] ?? mime);
  if (labels.length === 0) {
    return 'Không chấp nhận định dạng tệp nào';
  }
  if (labels.length === 1) {
    return `Chỉ chấp nhận tệp ${labels[0]}`;
  }
  const last = labels[labels.length - 1];
  return `Chỉ chấp nhận tệp ${labels.slice(0, -1).join(', ')} hoặc ${last}`;
}

@Injectable()
export class StorageService {
  private readonly driver: StorageDriver;

  constructor(
    private readonly configService: ConfigService,
    minioDriver: MinioStorageDriver,
    localDriver: LocalStorageDriver,
  ) {
    const driverName = (this.configService.get<string>('STORAGE_DRIVER') ?? 'local') as
      | 'minio'
      | 'local';
    this.driver = driverName === 'minio' ? minioDriver : localDriver;
  }

  async uploadFile(file: Express.Multer.File, options: UploadOptions): Promise<StoredFile> {
    if (!file || !file.buffer || file.buffer.length === 0 || file.size === 0) {
      throw new BadRequestException('Tệp rỗng');
    }

    const maxSizeBytes = options.maxSizeBytes ?? MAX_UPLOAD_BYTES;
    if (file.size > maxSizeBytes) {
      throw new BadRequestException('Tệp vượt quá 10MB');
    }

    const detected = detectFileType(file.buffer);
    const allowedMimeTypes = options.allowedMimeTypes ?? ALLOWED_MIME_TYPES;

    if (!detected || !allowedMimeTypes.includes(detected.mimeType)) {
      throw new BadRequestException(buildAllowedMessage(allowedMimeTypes));
    }

    if (file.mimetype !== detected.mimeType) {
      throw new BadRequestException(MIME_MISMATCH_MESSAGE);
    }

    if (!FOLDER_REGEX.test(options.folder)) {
      throw new BadRequestException('Thư mục lưu không hợp lệ');
    }

    const key = `${options.folder}/${crypto.randomUUID()}.${detected.extension}`;
    const fileName = this.cleanFileName(file.originalname);

    await this.driver.put(key, file.buffer, detected.mimeType);

    return {
      key,
      fileName,
      fileSize: file.size,
      mimeType: detected.mimeType,
    };
  }

  async getPresignedUrl(
    key: string,
    expiresInSeconds: number = STORAGE_URL_TTL_SECONDS,
  ): Promise<string> {
    return this.driver.createReadUrl(key, expiresInSeconds);
  }

  async deleteFile(key: string): Promise<void> {
    await this.driver.remove(key);
  }

  async readStream(key: string): Promise<Express.Multer.File['stream']> {
    return this.driver.readStream(key);
  }

  private cleanFileName(originalname: string): string {
    const name = originalname.replace(/.*[\/\\]/, '').trim();
    return (name || 'tep-dinh-kem').slice(0, 255);
  }
}
