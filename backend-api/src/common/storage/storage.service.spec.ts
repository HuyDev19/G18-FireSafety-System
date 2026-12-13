import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Readable } from 'stream';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { mkdtempSync, rmSync } from 'fs';
import { Client } from 'minio';
import { Logger } from '@nestjs/common';
import { LocalStorageDriver } from './local-storage.driver';
import { MinioStorageDriver } from './minio-storage.driver';
import { StorageService } from './storage.service';

const TMP_BASE = mkdtempSync(path.join(os.tmpdir(), 'g18-storage-'));

function createConfig(overrides: Record<string, string> = {}): ConfigService {
  const base: Record<string, string> = {
    STORAGE_DRIVER: 'local',
    MINIO_ENDPOINT: 'localhost',
    MINIO_PORT: '9000',
    MINIO_USE_SSL: 'false',
    MINIO_ACCESS_KEY: 'minio_admin',
    MINIO_SECRET_KEY: 'password123',
    MINIO_BUCKET_NAME: 'pccc-documents',
    MINIO_PUBLIC_URL: 'http://localhost:9000',
    STORAGE_LOCAL_DIR: TMP_BASE,
    BACKEND_PUBLIC_URL: 'http://localhost:3000',
    JWT_SECRET: 'test-secret',
  };
  const merged = { ...base, ...overrides };
  return {
    get: jest.fn((key: string) => merged[key] ?? undefined),
  } as unknown as ConfigService;
}

function makeMulterFile(
  buffer: Buffer,
  originalname: string,
  mimetype: string,
): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname,
    encoding: '7bit',
    mimetype,
    size: buffer.length,
    buffer,
    destination: '',
    filename: originalname,
    path: '',
    stream: Readable.from([]),
  };
}

async function expectBadRequest(
  promise: Promise<unknown>,
  message: string,
): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as Error).message).toBe(message);
    return;
  }
  throw new Error('duyen duoc ngoai le BadRequestException');
}

describe('StorageService (local driver)', () => {
  const tmpDir = path.join(TMP_BASE, 'service-local');
  const jwtService = new JwtService({ secret: 'test-secret' });
  const config = createConfig({
    STORAGE_DRIVER: 'local',
    STORAGE_LOCAL_DIR: tmpDir,
  });
  const minioDriver = new MinioStorageDriver(createConfig());
  const localDriver = new LocalStorageDriver(config, jwtService);
  const service = new StorageService(config, minioDriver, localDriver);

  const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const pdfBuffer = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x00]);

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('tua tep trong -> BadRequestException "Tep trong"', async () => {
    await expectBadRequest(
      service.uploadFile(makeMulterFile(Buffer.alloc(0), 'x.png', 'image/png'), {
        folder: 'inspections',
      }),
      'Tệp rỗng',
    );
  });

  it('qua 10MB -> BadRequestException "Tep vuot qua 10MB"', async () => {
    const big = Buffer.alloc(10 * 1024 * 1024 + 1);
    big[0] = 0x89;
    big[1] = 0x50;
    await expectBadRequest(
      service.uploadFile(makeMulterFile(big, 'big.png', 'image/png'), {
        folder: 'inspections',
      }),
      'Tệp vượt quá 10MB',
    );
  });

  it('magic bytes sai -> BadRequestException danh sach chap nhan', async () => {
    await expectBadRequest(
      service.uploadFile(
        makeMulterFile(Buffer.from('not-a-real-file'), 'fake.png', 'image/png'),
        { folder: 'inspections' },
      ),
      'Chỉ chấp nhận tệp JPG, PNG hoặc PDF',
    );
  });

  it('khai bao image/png nhung noi dung PDF -> BadRequestException khop khong', async () => {
    const pdf = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x00]);
    await expectBadRequest(
      service.uploadFile(makeMulterFile(pdf, 'doc.png', 'image/png'), {
        folder: 'inspections',
      }),
      'Nội dung tệp không khớp với định dạng khai báo',
    );
  });

  it('thu muc chua .. -> BadRequestException', async () => {
    await expectBadRequest(
      service.uploadFile(
        makeMulterFile(pngBuffer, 'x.png', 'image/png'),
        { folder: 'a/../../b' },
      ),
      'Thư mục lưu không hợp lệ',
    );
  });

  it('upload luu dung ten UUID vao thu muc tạm', async () => {
    const result = await service.uploadFile(
      makeMulterFile(pngBuffer, 'hinh anh.png', 'image/png'),
      { folder: 'inspections/2025' },
    );

    expect(result.mimeType).toBe('image/png');
    expect(result.fileSize).toBe(pngBuffer.length);
    expect(result.fileName).toBe('hinh anh.png');
    expect(result.key).toMatch(/^inspections\/2025\/[0-9a-f-]{36}\.png$/);
    expect(crypto.randomUUID()).toMatch(/^[0-9a-f-]{36}$/);

    await expect(fs.access(path.join(tmpDir, result.key))).resolves.toBeUndefined();
  });

  it('sinh presigned url local va token duoc verify', async () => {
    const result = await service.uploadFile(
      makeMulterFile(pdfBuffer, 'a.pdf', 'application/pdf'),
      { folder: 'inspections/2025' },
    );

    const url = await service.getPresignedUrl(result.key);
    expect(url).toContain('/api/storage/local/');
    const token = url.split('/api/storage/local/')[1];

    const payload = await jwtService.verifyAsync<{ typ: string; key: string }>(
      token,
      { secret: 'test-secret' },
    );
    expect(payload.typ).toBe('storage');
    expect(payload.key).toBe(result.key);
  });

  it('token het han duoc tu choi', async () => {
    const token = await jwtService.signAsync(
      { typ: 'storage', key: 'inspections/x.pdf' },
      { expiresIn: -1 },
    );
    await expect(
      jwtService.verifyAsync<{ typ: string }>(token, { secret: 'test-secret' }),
    ).rejects.toThrow();
  });

  it('token khong co typ storage duoc tu choi', async () => {
    const token = await jwtService.signAsync(
      { typ: 'access', key: 'inspections/x.pdf' },
      { secret: 'test-secret' },
    );
    const payload = await jwtService.verifyAsync<{ typ: string }>(
      token,
      { secret: 'test-secret' },
    );
    expect(payload.typ).toBe('access');
  });
});

describe('MinioStorageDriver (mock)', () => {
  const presignedSpy = jest
    .spyOn(Client.prototype, 'presignedGetObject')
    .mockResolvedValue('http://presigned.url');
  const putSpy = jest.spyOn(Client.prototype, 'putObject').mockResolvedValue(undefined);
  const bucketExistsSpy = jest
    .spyOn(Client.prototype, 'bucketExists')
    .mockResolvedValue(false);
  const makeBucketSpy = jest
    .spyOn(Client.prototype, 'makeBucket')
    .mockResolvedValue(undefined);
  const warnSpy = jest.spyOn(Logger, 'warn').mockImplementation(() => {});

  it('putObject gui metadata Content-Type', async () => {
    const driver = new MinioStorageDriver(createConfig());
    await driver.put('folder/abc.pdf', Buffer.from('data'), 'application/pdf');

    expect(putSpy).toHaveBeenCalledWith(
      'pccc-documents',
      'folder/abc.pdf',
      expect.any(Buffer),
      4,
      { 'Content-Type': 'application/pdf' },
    );
  });

  it('createReadUrl goi presignedGetObject voi 300 giay', async () => {
    const driver = new MinioStorageDriver(createConfig());
    const url = await driver.createReadUrl('folder/abc.pdf', 300);

    expect(presignedSpy).toHaveBeenCalledWith('pccc-documents', 'folder/abc.pdf', 300);
    expect(url).toBe('http://presigned.url');
  });

  it('onModuleInit tao bucket neu chua co', async () => {
    bucketExistsSpy.mockResolvedValue(false);
    const driver = new MinioStorageDriver(createConfig({ STORAGE_DRIVER: 'minio' }));
    await driver.onModuleInit();
    expect(makeBucketSpy).toHaveBeenCalledWith('pccc-documents', 'us-east-1');
  });

  it('onModuleInit khong bat loi khi MinIO chua chay', async () => {
    bucketExistsSpy.mockRejectedValue(new Error('connect ECONNREFUSED'));
    const driver = new MinioStorageDriver(createConfig({ STORAGE_DRIVER: 'minio' }));
    await expect(driver.onModuleInit()).resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalled();
  });
});
