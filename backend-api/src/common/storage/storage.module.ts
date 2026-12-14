import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { StorageController } from './storage.controller';
import { StorageService } from './storage.service';
import { LocalStorageDriver } from './local-storage.driver';
import { MinioStorageDriver } from './minio-storage.driver';

const JWT_SECRET_FALLBACK = 'g18_pccc_jwt_secret_key_change_me_in_production';
const STORAGE_SECRET_SUFFIX = '::storage-link';

/**
 * Khóa ký token xem tệp cục bộ luôn KHÁC khóa token đăng nhập, để token xem tệp
 * không thể bị dùng làm Bearer đăng nhập (và ngược lại).
 */
export function resolveStorageTokenSecret(configService: ConfigService): string {
  const dedicated = configService.get<string>('STORAGE_TOKEN_SECRET');
  if (dedicated) {
    return dedicated;
  }
  const loginSecret = configService.get<string>('JWT_SECRET') ?? JWT_SECRET_FALLBACK;
  return `${loginSecret}${STORAGE_SECRET_SUFFIX}`;
}

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        secret: resolveStorageTokenSecret(configService),
      }),
      inject: [ConfigService],
    }),
  ],
  providers: [StorageService, MinioStorageDriver, LocalStorageDriver],
  controllers: [StorageController],
  exports: [StorageService],
})
export class StorageModule {}
