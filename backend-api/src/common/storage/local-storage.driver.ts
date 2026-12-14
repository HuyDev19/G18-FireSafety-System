import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Readable } from 'stream';
import { createReadStream } from 'fs';
import * as fs from 'fs/promises';
import * as path from 'path';
import { StorageDriver } from './storage.types';

const STORAGE_KEY_REGEX = /^[a-z0-9_-]+(\/[a-z0-9_-]+)*\/[0-9a-f-]{36}\.(jpg|png|pdf)$/;

@Injectable()
export class LocalStorageDriver implements StorageDriver {
  private readonly rootDir: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
  ) {
    this.rootDir =
      this.configService.get<string>('STORAGE_LOCAL_DIR') ??
      path.join(process.cwd(), 'uploads');
  }

  async put(key: string, buffer: Buffer, mimeType: string): Promise<void> {
    this.assertKeySafe(key);
    const filePath = this.resolvePath(key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, buffer);
  }

  async createReadUrl(key: string, expiresInSeconds = 300): Promise<string> {
    this.assertKeySafe(key);
    const token = await this.jwtService.signAsync(
      { typ: 'storage', key },
      { expiresIn: expiresInSeconds },
    );
    const publicUrl =
      this.configService.get<string>('BACKEND_PUBLIC_URL') ?? 'http://localhost:3000';
    return `${publicUrl}/api/storage/local/${token}`;
  }

  async remove(key: string): Promise<void> {
    this.assertKeySafe(key);
    try {
      await fs.unlink(this.resolvePath(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  async readStream(key: string): Promise<Readable> {
    this.assertKeySafe(key);
    const filePath = this.resolvePath(key);
    try {
      await fs.access(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundException('Tệp không tồn tại hoặc đã bị xóa');
      }
      throw error;
    }
    return createReadStream(filePath);
  }

  private assertKeySafe(key: string): void {
    if (!STORAGE_KEY_REGEX.test(key)) {
      throw new BadRequestException('Khóa lưu tệp không hợp lệ');
    }

    const rootResolved = path.resolve(this.rootDir);
    const filePath = path.resolve(rootResolved, key);
    const isInside =
      filePath === rootResolved || filePath.startsWith(rootResolved + path.sep);
    if (!isInside) {
      throw new BadRequestException('Khóa lưu tệp vượt quá thư mục gốc');
    }
  }

  private resolvePath(key: string): string {
    return path.resolve(this.rootDir, key);
  }
}
