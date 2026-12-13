import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PassThrough, Readable } from 'stream';
import { Response } from 'express';
import { StorageController } from './storage.controller';
import { StorageService } from './storage.service';

const SECRET = 'test-secret';
const KEY = 'inspections/2025/00000000-0000-0000-0000-000000000000.pdf';

function createConfig(driver: string): ConfigService {
  return {
    get: jest.fn((key: string) => {
      if (key === 'STORAGE_DRIVER') {
        return driver;
      }
      if (key === 'JWT_SECRET') {
        return SECRET;
      }
      return undefined;
    }),
  } as unknown as ConfigService;
}

function createResponse(): Response {
  const res = new PassThrough() as unknown as Response;
  res.setHeader = jest.fn();
  res.status = jest.fn().mockReturnThis();
  res.pipe = jest.fn();
  return res;
}

async function signToken(
  jwtService: JwtService,
  payload: Record<string, unknown>,
  options?: Record<string, unknown>,
): Promise<string> {
  return jwtService.signAsync(payload, options);
}

describe('StorageController', () => {
  const jwtService = new JwtService({ secret: SECRET });
  const readStreamMock = jest.fn();
  const storageService = { readStream: readStreamMock } as unknown as StorageService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('tra ve 404 neu STORAGE_DRIVER khong phai local', async () => {
    const controller = new StorageController(
      storageService,
      createConfig('minio'),
      jwtService,
    );
    const res = createResponse();

    await expect(
      controller.serveLocalFile('whatever', res),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(readStreamMock).not.toHaveBeenCalled();
  });

  it('tu choi token khong hop le', async () => {
    const controller = new StorageController(
      storageService,
      createConfig('local'),
      jwtService,
    );
    const res = createResponse();

    await expect(
      controller.serveLocalFile('not-a-valid-token', res),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('tu choi token het han', async () => {
    const controller = new StorageController(
      storageService,
      createConfig('local'),
      jwtService,
    );
    const res = createResponse();
    const token = await signToken(
      jwtService,
      { typ: 'storage', key: KEY },
      { expiresIn: -1 },
    );

    await expect(controller.serveLocalFile(token, res)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('tu choi token co typ khac storage', async () => {
    const controller = new StorageController(
      storageService,
      createConfig('local'),
      jwtService,
    );
    const res = createResponse();
    const token = await signToken(jwtService, { typ: 'access', key: KEY });

    await expect(controller.serveLocalFile(token, res)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('phuc vu stream tep voi token hop le', async () => {
    const controller = new StorageController(
      storageService,
      createConfig('local'),
      jwtService,
    );
    const res = createResponse();
    const stream = Readable.from([Buffer.from('noi dung tep')]);
    readStreamMock.mockResolvedValue(stream);
    const token = await signToken(jwtService, { typ: 'storage', key: KEY });

    await controller.serveLocalFile(token, res);

    expect(readStreamMock).toHaveBeenCalledWith(KEY);
    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');

    const received: Buffer[] = [];
    res.on('data', (chunk: Buffer) => received.push(chunk));
    await new Promise<void>((resolve) => res.once('end', resolve));
    expect(Buffer.concat(received).toString('utf8')).toBe('noi dung tep');

    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    expect(res.setHeader).toHaveBeenCalledWith(
      'X-Content-Type-Options',
      'nosniff',
    );
    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      expect.stringContaining('inline; filename='),
    );
  });
});
