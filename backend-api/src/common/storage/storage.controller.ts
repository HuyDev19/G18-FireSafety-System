import {
  Controller,
  Get,
  NotFoundException,
  Param,
  UnauthorizedException,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Readable } from 'stream';
import { StorageService } from './storage.service';

interface StorageTokenPayload {
  typ: string;
  key: string;
}

const CONTENT_TYPE_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
};

@Controller('storage')
@ApiTags('Storage')
export class StorageController {
  constructor(
    private readonly storageService: StorageService,
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
  ) {}

  @Get('local/:token')
  @ApiOperation({ summary: 'Tải tệp lưu cục bộ qua token có thời hạn' })
  async serveLocalFile(@Param('token') token: string, @Res() res: Response): Promise<void> {
    const driver = this.configService.get<string>('STORAGE_DRIVER') ?? 'local';
    if (driver !== 'local') {
      throw new NotFoundException();
    }

    let payload: StorageTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<StorageTokenPayload>(token);
    } catch {
      throw new UnauthorizedException(
        'Liên kết tải tệp không hợp lệ hoặc đã hết hạn',
      );
    }

    if (payload.typ !== 'storage' || typeof payload.key !== 'string') {
      throw new UnauthorizedException(
        'Liên kết tải tệp không hợp lệ hoặc đã hết hạn',
      );
    }

    let stream: Readable;
    try {
      stream = await this.storageService.readStream(payload.key);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') {
        throw new NotFoundException();
      }
      throw error;
    }

    const ext = payload.key.slice(payload.key.lastIndexOf('.')).toLowerCase();
    res.setHeader('Content-Type', CONTENT_TYPE_BY_EXT[ext] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(this.fileNameOfKey(payload.key))}"`,
    );

    stream.on('error', (error: NodeJS.ErrnoException) => {
      if (!res.headersSent) {
        const notFound = error?.code === 'ENOENT';
        res.status(notFound ? 404 : 500).json({
          success: false,
          message: notFound
            ? 'Tệp không tồn tại hoặc đã bị xóa'
            : 'Không thể đọc tệp, vui lòng thử lại sau',
          statusCode: notFound ? 404 : 500,
        });
      } else {
        res.destroy();
      }
    });
    res.on('close', () => {
      stream.destroy();
    });
    stream.pipe(res);
  }

  private fileNameOfKey(key: string): string {
    return key.split('/').pop() ?? key;
  }
}
