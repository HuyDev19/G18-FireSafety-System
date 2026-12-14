import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { Response } from 'express';
import { mkdtempSync, rmSync } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PassThrough, Readable } from 'stream';
import { StorageController } from './storage.controller';
import { StorageModule } from './storage.module';
import { StorageService } from './storage.service';

const SECRET = 'login-secret-missing-file';
const MISSING_KEY = 'evidences/22222222-2222-2222-2222-222222222222.png';
const ENV_KEYS = ['JWT_SECRET', 'STORAGE_DRIVER', 'STORAGE_LOCAL_DIR', 'STORAGE_TOKEN_SECRET'];

function createRes(): Response & { json: jest.Mock; status: jest.Mock } {
  const res = new PassThrough() as unknown as Response & {
    json: jest.Mock;
    status: jest.Mock;
  };
  res.setHeader = jest.fn();
  res.status = jest.fn().mockReturnThis();
  res.json = jest.fn();
  res.destroy = jest.fn() as never;
  return res;
}

describe('Tệp local bị xóa không làm sập tiến trình', () => {
  const saved: Record<string, string | undefined> = {};
  let tmpDir: string;
  let controller: StorageController;
  let storageService: StorageService;
  let storageJwt: JwtService;

  beforeAll(async () => {
    ENV_KEYS.forEach((k) => (saved[k] = process.env[k]));
    tmpDir = mkdtempSync(path.join(os.tmpdir(), 'g18-missing-'));
    process.env.JWT_SECRET = SECRET;
    process.env.STORAGE_DRIVER = 'local';
    process.env.STORAGE_LOCAL_DIR = tmpDir;
    delete process.env.STORAGE_TOKEN_SECRET;

    const moduleRef = await Test.createTestingModule({ imports: [StorageModule] }).compile();
    controller = moduleRef.get(StorageController);
    storageService = moduleRef.get(StorageService);
    storageJwt = moduleRef.get(JwtService);
  });

  afterAll(() => {
    ENV_KEYS.forEach((k) => {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    });
    rmSync(tmpDir, { recursive: true, force: true });
  });

  const tokenFor = (key: string) =>
    storageJwt.signAsync({ typ: 'storage', key }, { expiresIn: 300 });

  it('key hợp lệ nhưng tệp không tồn tại -> 404, không crash', async () => {
    const token = await tokenFor(MISSING_KEY);
    await expect(controller.serveLocalFile(token, createRes())).rejects.toThrow(
      NotFoundException,
    );
    await expect(storageService.readStream(MISSING_KEY)).rejects.toThrow(
      'Tệp không tồn tại hoặc đã bị xóa',
    );
  });

  it('key chứa .. hoặc sai định dạng -> 400', async () => {
    const badKeys = [
      '../evidences/x.jpg',
      'evidences/../../etc/passwd',
      '/abs/x.jpg',
      'a b/x.jpg',
    ];
    for (const bad of badKeys) {
      await expect(controller.serveLocalFile(await tokenFor(bad), createRes())).rejects.toThrow(
        BadRequestException,
      );
    }
  });

  it('stream phát lỗi sau khi gọi -> phản hồi 500, không uncaught', async () => {
    const stream = new Readable({ read() {} });
    jest.spyOn(storageService, 'readStream').mockResolvedValue(stream as never);
    const res = createRes();

    await controller.serveLocalFile(await tokenFor(MISSING_KEY), res);
    stream.emit('error', Object.assign(new Error('EIO'), { code: 'EIO' }));

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    jest.restoreAllMocks();
  });

  it('stream phát ENOENT sau khi gọi -> phản hồi 404', async () => {
    const stream = new Readable({ read() {} });
    jest.spyOn(storageService, 'readStream').mockResolvedValue(stream as never);
    const res = createRes();

    await controller.serveLocalFile(await tokenFor(MISSING_KEY), res);
    stream.emit('error', Object.assign(new Error('gone'), { code: 'ENOENT' }));

    expect(res.status).toHaveBeenCalledWith(404);
    jest.restoreAllMocks();
  });

  it('đã gửi header mà lỗi -> hủy kết nối; ngắt -> dọn stream', async () => {
    const stream = new Readable({ read() {} });
    jest.spyOn(storageService, 'readStream').mockResolvedValue(stream as never);
    const res = createRes();
    Object.defineProperty(res, 'headersSent', { value: true });

    await controller.serveLocalFile(await tokenFor(MISSING_KEY), res);
    stream.emit('error', new Error('đứt giữa chừng'));
    expect(res.destroy).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();

    const stream2 = new Readable({ read() {} });
    jest.spyOn(storageService, 'readStream').mockResolvedValue(stream2 as never);
    const res2 = createRes();
    await controller.serveLocalFile(await tokenFor(MISSING_KEY), res2);
    res2.emit('close');
    expect(stream2.destroyed).toBe(true);
    jest.restoreAllMocks();
  });
});
