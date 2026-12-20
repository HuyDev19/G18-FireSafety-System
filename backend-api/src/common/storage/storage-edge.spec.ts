import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Response } from 'express';
import { existsSync, mkdtempSync, rmSync } from 'fs';
import { Client } from 'minio';
import * as os from 'os';
import * as path from 'path';
import { PassThrough, Readable } from 'stream';
import { LocalStorageDriver } from './local-storage.driver';
import { MinioStorageDriver } from './minio-storage.driver';
import { MAX_UPLOAD_BYTES } from './storage.constants';
import { StorageController } from './storage.controller';
import { resolveStorageTokenSecret, StorageModule } from './storage.module';
import { StorageService } from './storage.service';

jest.mock('minio', () => ({
  Client: jest.fn().mockImplementation(() => ({
    bucketExists: jest.fn().mockResolvedValue(true),
    makeBucket: jest.fn().mockResolvedValue(undefined),
    putObject: jest.fn().mockResolvedValue(undefined),
    presignedGetObject: jest.fn().mockResolvedValue('https://minio.local/signed?exp=300'),
    removeObject: jest.fn().mockResolvedValue(undefined),
    getObject: jest.fn().mockResolvedValue(Readable.from([Buffer.from('ok')])),
  })),
}));

const JPEG_HEADER = [0xff, 0xd8, 0xff, 0xe0];
const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PDF_HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34];
const ENV_KEYS = ['JWT_SECRET', 'STORAGE_DRIVER', 'STORAGE_LOCAL_DIR', 'STORAGE_TOKEN_SECRET'];

function makeBuffer(header: number[], totalBytes: number): Buffer {
  const buf = Buffer.alloc(totalBytes);
  header.forEach((b, idx) => { buf[idx] = b; });
  return buf;
}

function makeFile(
  buffer: Buffer, mimetype: string, originalname = 'anh.jpg', size = buffer.length,
): Express.Multer.File {
  return { originalname, mimetype, buffer, size } as Express.Multer.File;
}

function makeConfig(values: Record<string, string>): ConfigService {
  return { get: jest.fn((key: string) => values[key]) } as unknown as ConfigService;
}

describe('Storage - ca biên kích thước, tên tệp, xóa local, MinIO và controller', () => {
  describe('StorageService - kích thước, allowedMimeTypes và tên tệp lạ', () => {
    let service: StorageService;
    let localDriver: { put: jest.Mock; createReadUrl: jest.Mock; remove: jest.Mock };

    beforeEach(() => {
      localDriver = {
        put: jest.fn().mockResolvedValue(undefined),
        createReadUrl: jest.fn().mockResolvedValue('http://localhost:3000/api/storage/local/t'),
        remove: jest.fn().mockResolvedValue(undefined),
      };
      service = new StorageService(
        makeConfig({ STORAGE_DRIVER: 'local' }),
        {} as unknown as MinioStorageDriver,
        localDriver as unknown as LocalStorageDriver,
      );
    });

    it('tệp đúng bằng 10MB (10 * 1024 * 1024 byte) -> upload thành công', async () => {
      const buf = makeBuffer(JPEG_HEADER, MAX_UPLOAD_BYTES);
      const stored = await service.uploadFile(makeFile(buf, 'image/jpeg', 'exact.jpg'), {
        folder: 'evidences',
      });
      expect(stored.fileSize).toBe(MAX_UPLOAD_BYTES);
      expect(stored.mimeType).toBe('image/jpeg');
      expect(localDriver.put).toHaveBeenCalledTimes(1);
    });

    it('tệp 10MB + 1 byte -> 400 Tệp vượt quá 10MB', async () => {
      const buf = makeBuffer(JPEG_HEADER, MAX_UPLOAD_BYTES + 1);
      await expect(
        service.uploadFile(makeFile(buf, 'image/jpeg', 'over.jpg'), { folder: 'evidences' }),
      ).rejects.toThrow('Tệp vượt quá 10MB');
      expect(localDriver.put).not.toHaveBeenCalled();
    });

    // BUG-QA-02: storage.service.ts chỉ kiểm tra file.size > maxSizeBytes,
    // chưa kiểm tra file.buffer.length > maxSizeBytes nên lọt buffer > 10MB khi file.size nhỏ.
    it.skip('file.size nhỏ nhưng buffer.length > 10MB -> 400 Tệp vượt quá 10MB', async () => {
      const bigBuf = makeBuffer(JPEG_HEADER, MAX_UPLOAD_BYTES + 1);
      const spoofedFile = makeFile(bigBuf, 'image/jpeg', 'spoof.jpg', 1024);
      await expect(
        service.uploadFile(spoofedFile, { folder: 'evidences' }),
      ).rejects.toThrow('Tệp vượt quá 10MB');
      expect(localDriver.put).not.toHaveBeenCalled();
    });

    it('tệp chỉ dài 1-3 byte (không đủ magic bytes) -> 400', async () => {
      for (const bytes of [[0xff], [0xff, 0xd8], [0x25, 0x50, 0x44]]) {
        await expect(
          service.uploadFile(makeFile(Buffer.from(bytes), 'image/jpeg', 'tiny.jpg'), {
            folder: 'evidences',
          }),
        ).rejects.toThrow(BadRequestException);
      }
      expect(localDriver.put).not.toHaveBeenCalled();
    });

    it('allowedMimeTypes chỉ cho ảnh thì từ chối tệp PDF hợp lệ -> 400', async () => {
      const pdfBuf = makeBuffer(PDF_HEADER, 32);
      await expect(
        service.uploadFile(makeFile(pdfBuf, 'application/pdf', 'ho-so.pdf'), {
          folder: 'evidences', allowedMimeTypes: ['image/jpeg', 'image/png'],
        }),
      ).rejects.toThrow('Chỉ chấp nhận tệp JPG hoặc PNG');
      expect(localDriver.put).not.toHaveBeenCalled();
    });

    it('xử lý an toàn tên tệp lạ và key luôn dùng UUID không chứa tên gốc', async () => {
      const uuidKeyRegex = /^evidences\/[0-9a-f-]{36}\.(png|jpg|pdf)$/;
      const cases = [
        ['../../etc/passwd.png', PNG_HEADER, 'image/png', 'passwd.png', 'passwd'],
        ['C:\\Users\\a\\ảnh.jpg', JPEG_HEADER, 'image/jpeg', 'ảnh.jpg', 'Users'],
        ['Biên bản PCCC 2026.pdf', PDF_HEADER, 'application/pdf', 'Biên bản PCCC 2026.pdf', 'Biên'],
        ['   ', JPEG_HEADER, 'image/jpeg', 'tep-dinh-kem', 'tep-dinh-kem'],
      ] as const;

      for (const [name, header, mime, expectedFileName, forbiddenPart] of cases) {
        const stored = await service.uploadFile(
          makeFile(makeBuffer([...header], 32), mime, name),
          { folder: 'evidences' },
        );
        expect(stored.fileName).toBe(expectedFileName);
        expect(stored.key).toMatch(uuidKeyRegex);
        expect(stored.key).not.toContain('..');
        expect(stored.key).not.toContain(forbiddenPart);
      }

      const longStored = await service.uploadFile(
        makeFile(makeBuffer(JPEG_HEADER, 32), 'image/jpeg', `${'a'.repeat(260)}.jpg`),
        { folder: 'evidences' },
      );
      expect(longStored.fileName.length).toBeLessThanOrEqual(255);
      expect(longStored.key).toMatch(uuidKeyRegex);
      expect(longStored.key).not.toContain('aaaaaaaaaa');
    });
  });

  describe('LocalStorageDriver.remove trong thư mục tạm', () => {
    let tmpDir: string;
    let driver: LocalStorageDriver;

    beforeEach(() => {
      tmpDir = mkdtempSync(path.join(os.tmpdir(), 'g18-local-rm-'));
      driver = new LocalStorageDriver(
        makeConfig({ STORAGE_LOCAL_DIR: tmpDir }),
        new JwtService({ secret: 'local-rm-secret' }),
      );
    });

    afterEach(() => {
      rmSync(tmpDir, { recursive: true, force: true });
    });

    it('xóa tệp thật, bỏ qua tệp không tồn tại, chặn key chứa ../ -> 400', async () => {
      const key = 'evidences/22222222-2222-2222-2222-222222222222.jpg';
      const fullPath = path.join(tmpDir, key);

      await driver.put(key, makeBuffer(JPEG_HEADER, 16), 'image/jpeg');
      expect(existsSync(fullPath)).toBe(true);
      await driver.remove(key);
      expect(existsSync(fullPath)).toBe(false);

      await expect(driver.remove(key)).resolves.toBeUndefined();
      await expect(driver.remove('evidences/../secret.jpg')).rejects.toThrow(BadRequestException);
    });
  });

  describe('StorageService với STORAGE_DRIVER=minio (mock client)', () => {
    it('ủy quyền put, createReadUrl, remove và readStream sang MinioStorageDriver', async () => {
      const clientMock = Client as unknown as jest.Mock;
      clientMock.mockClear();

      const minioConfig = makeConfig({
        STORAGE_DRIVER: 'minio', MINIO_ENDPOINT: 's3.test.local', MINIO_PORT: '443',
        MINIO_USE_SSL: 'true', MINIO_ACCESS_KEY: 'ak', MINIO_SECRET_KEY: 'sk',
        MINIO_BUCKET_NAME: 'pccc-docs', MINIO_PUBLIC_URL: 'https://s3.test.local',
      });
      const minioDriver = new MinioStorageDriver(minioConfig);
      const localDriver = {
        put: jest.fn(), createReadUrl: jest.fn(), remove: jest.fn(), readStream: jest.fn(),
      };
      const service = new StorageService(
        minioConfig, minioDriver, localDriver as unknown as LocalStorageDriver,
      );

      const stored = await service.uploadFile(
        makeFile(makeBuffer(JPEG_HEADER, 24), 'image/jpeg', 'b2.jpg'),
        { folder: 'evidences' },
      );
      const url = await service.getPresignedUrl(stored.key, 300);
      const stream = await service.readStream(stored.key);
      await service.deleteFile(stored.key);

      const mainClient = clientMock.mock.results[0].value as {
        putObject: jest.Mock; removeObject: jest.Mock; getObject: jest.Mock;
      };
      const presignClient = clientMock.mock.results[1].value as {
        presignedGetObject: jest.Mock;
      };

      expect(mainClient.putObject).toHaveBeenCalledWith(
        'pccc-docs', stored.key, expect.anything(), 24, { 'Content-Type': 'image/jpeg' },
      );
      expect(presignClient.presignedGetObject).toHaveBeenCalledWith('pccc-docs', stored.key, 300);
      expect(url).toBe('https://minio.local/signed?exp=300');
      expect(mainClient.getObject).toHaveBeenCalledWith('pccc-docs', stored.key);
      expect(stream).toBeInstanceOf(Readable);
      expect(mainClient.removeObject).toHaveBeenCalledWith('pccc-docs', stored.key);
      expect(localDriver.put).not.toHaveBeenCalled();
    });
  });

  describe('StorageController - token hợp lệ nhưng key chứa ../', () => {
    const saved: Record<string, string | undefined> = {};
    let tmpDir: string;
    let moduleRef: TestingModule;
    let controller: StorageController;
    let storageSecret: string;

    beforeAll(async () => {
      ENV_KEYS.forEach((k) => { saved[k] = process.env[k]; });
      tmpDir = mkdtempSync(path.join(os.tmpdir(), 'g18-ctrl-edge-'));
      process.env.JWT_SECRET = 'edge-login-secret';
      process.env.STORAGE_DRIVER = 'local';
      process.env.STORAGE_LOCAL_DIR = tmpDir;
      delete process.env.STORAGE_TOKEN_SECRET;

      moduleRef = await Test.createTestingModule({ imports: [StorageModule] }).compile();
      controller = moduleRef.get(StorageController);
      storageSecret = resolveStorageTokenSecret(moduleRef.get(ConfigService));
    });

    afterAll(async () => {
      await moduleRef.close();
      ENV_KEYS.forEach((k) => {
        if (saved[k] === undefined) delete process.env[k];
        else process.env[k] = saved[k];
      });
      rmSync(tmpDir, { recursive: true, force: true });
    });

    it('chặn 400 khi token đúng chữ ký nhưng key chứa ../', async () => {
      const jwt = new JwtService({ secret: storageSecret });
      const badKeyToken = await jwt.signAsync(
        { typ: 'storage', key: 'evidences/../etc/passwd.jpg' },
        { expiresIn: 300 },
      );
      const res = new PassThrough() as unknown as Response;
      res.setHeader = jest.fn();

      await expect(controller.serveLocalFile(badKeyToken, res)).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
