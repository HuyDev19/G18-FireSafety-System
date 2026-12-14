import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'minio';
import { MinioStorageDriver } from './minio-storage.driver';

jest.mock('minio', () => ({
  Client: jest.fn().mockImplementation(() => ({
    bucketExists: jest.fn().mockResolvedValue(true),
    makeBucket: jest.fn().mockResolvedValue(undefined),
    putObject: jest.fn().mockResolvedValue(undefined),
    presignedGetObject: jest.fn().mockResolvedValue('https://signed'),
    removeObject: jest.fn().mockResolvedValue(undefined),
    getObject: jest.fn(),
  })),
}));

function makeConfig(overrides: Record<string, string> = {}): ConfigService {
  const values: Record<string, string> = {
    STORAGE_DRIVER: 'local',
    MINIO_ENDPOINT: 'localhost',
    MINIO_PORT: '9000',
    MINIO_USE_SSL: 'false',
    MINIO_ACCESS_KEY: 'key',
    MINIO_SECRET_KEY: 'secret',
    MINIO_BUCKET_NAME: 'pccc-documents',
    ...overrides,
  };
  return {
    get: jest.fn((k: string) => values[k]),
  } as unknown as ConfigService;
}

describe('MinioStorageDriver - URL port & onModuleInit', () => {
  const clientMock = Client as unknown as jest.Mock;

  beforeEach(() => {
    clientMock.mockClear();
  });

  it('MINIO_PUBLIC_URL https không ghi cổng -> port 443, useSSL true', () => {
    new MinioStorageDriver(makeConfig({ MINIO_PUBLIC_URL: 'https://minio.example.com' }));
    expect(clientMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        endPoint: 'minio.example.com',
        port: 443,
        useSSL: true,
        region: 'us-east-1',
      }),
    );
  });

  it('MINIO_PUBLIC_URL http://localhost:9000 -> port 9000, useSSL false', () => {
    new MinioStorageDriver(makeConfig({ MINIO_PUBLIC_URL: 'http://localhost:9000' }));
    expect(clientMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        endPoint: 'localhost',
        port: 9000,
        useSSL: false,
      }),
    );
  });

  it('MINIO_PUBLIC_URL http không ghi cổng -> port 80, useSSL false', () => {
    new MinioStorageDriver(makeConfig({ MINIO_PUBLIC_URL: 'http://host' }));
    expect(clientMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        endPoint: 'host',
        port: 80,
        useSSL: false,
      }),
    );
  });

  it('onModuleInit không kết nối hoặc cảnh báo khi STORAGE_DRIVER=local', async () => {
    const warnSpy = jest.spyOn(Logger, 'warn').mockImplementation(() => {});
    const driver = new MinioStorageDriver(makeConfig({ STORAGE_DRIVER: 'local' }));
    await driver.onModuleInit();

    const mainClient = clientMock.mock.results[0].value as { bucketExists: jest.Mock };
    expect(mainClient.bucketExists).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
