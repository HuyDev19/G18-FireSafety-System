import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import { Response } from 'express';
import { mkdtempSync, rmSync } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PassThrough } from 'stream';
import { LocalStorageDriver } from './local-storage.driver';
import { StorageController } from './storage.controller';
import { StorageModule } from './storage.module';

const LOGIN_SECRET = 'login-secret-for-test';
const KEY = 'evidences/11111111-1111-1111-1111-111111111111.jpg';
const ENV_KEYS = ['JWT_SECRET', 'STORAGE_DRIVER', 'STORAGE_LOCAL_DIR', 'STORAGE_TOKEN_SECRET'];

function createRes(): Response {
  const res = new PassThrough() as unknown as Response;
  res.setHeader = jest.fn();
  res.status = jest.fn().mockReturnThis();
  (res as unknown as { json: jest.Mock }).json = jest.fn();
  return res;
}

describe('Token xem tệp cục bộ ký bằng khóa riêng', () => {
  const saved: Record<string, string | undefined> = {};
  let tmpDir: string;
  let driver: LocalStorageDriver;
  let controller: StorageController;
  const loginJwt = new JwtService({ secret: LOGIN_SECRET });

  beforeAll(async () => {
    ENV_KEYS.forEach((k) => (saved[k] = process.env[k]));
    tmpDir = mkdtempSync(path.join(os.tmpdir(), 'g18-token-'));
    process.env.JWT_SECRET = LOGIN_SECRET;
    process.env.STORAGE_DRIVER = 'local';
    process.env.STORAGE_LOCAL_DIR = tmpDir;
    delete process.env.STORAGE_TOKEN_SECRET;

    const moduleRef = await Test.createTestingModule({ imports: [StorageModule] }).compile();
    driver = moduleRef.get(LocalStorageDriver);
    controller = moduleRef.get(StorageController);
  });

  afterAll(() => {
    ENV_KEYS.forEach((k) => {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    });
    rmSync(tmpDir, { recursive: true, force: true });
  });

  async function tokenFromDriver(): Promise<string> {
    const url = await driver.createReadUrl(KEY, 300);
    return url.split('/api/storage/local/')[1];
  }

  it('a. token xem tệp KHÔNG verify được bằng JWT_SECRET đăng nhập', async () => {
    const token = await tokenFromDriver();
    await expect(loginJwt.verifyAsync(token)).rejects.toThrow();
  });

  it('b. token đăng nhập hợp lệ (có sub) bị từ chối 401', async () => {
    const loginToken = await loginJwt.signAsync({
      sub: 'user-1',
      email: 'a@b.vn',
      role: 'ADMIN',
      typ: 'storage',
      key: KEY,
    });
    await expect(controller.serveLocalFile(loginToken, createRes())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    const plainLogin = await loginJwt.signAsync({ sub: 'user-1', role: 'ADMIN' });
    await expect(controller.serveLocalFile(plainLogin, createRes())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('c. token xem tệp hợp lệ tải tệp đúng Content-Type và nosniff', async () => {
    await driver.put(KEY, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), 'image/jpeg');
    const res = createRes();
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    const ended = new Promise<void>((resolve) => res.once('end', resolve));

    await controller.serveLocalFile(await tokenFromDriver(), res);
    await ended;

    expect(Buffer.concat(chunks)[0]).toBe(0xff);
    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'image/jpeg');
    expect(res.setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  });

  it('d1. token hết hạn bị 401', async () => {
    const url = await driver.createReadUrl(KEY, -10);
    const token = url.split('/api/storage/local/')[1];
    await expect(controller.serveLocalFile(token, createRes())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('d2. token bị sửa chữ ký bị 401', async () => {
    const token = await tokenFromDriver();
    const tampered = `${token.slice(0, -4)}AAAA`;
    await expect(controller.serveLocalFile(tampered, createRes())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('d3. token thiếu key bị 401', async () => {
    const storageJwt = new JwtService({ secret: `${LOGIN_SECRET}::storage-link` });
    const noKey = await storageJwt.signAsync({ typ: 'storage' }, { expiresIn: 300 });
    await expect(controller.serveLocalFile(noKey, createRes())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('STORAGE_TOKEN_SECRET riêng được ưu tiên; mặc định khác JWT_SECRET', async () => {
    const { resolveStorageTokenSecret } = await import('./storage.module');
    const config = (values: Record<string, string>) => ({
      get: (k: string) => values[k],
    });
    expect(
      resolveStorageTokenSecret(config({ JWT_SECRET: 'x', STORAGE_TOKEN_SECRET: 'y' }) as never),
    ).toBe('y');
    expect(resolveStorageTokenSecret(config({ JWT_SECRET: 'x' }) as never)).toBe('x::storage-link');
  });
});
