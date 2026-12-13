import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { StorageController } from './storage.controller';
import { StorageService } from './storage.service';
import { LocalStorageDriver } from './local-storage.driver';
import { MinioStorageDriver } from './minio-storage.driver';

const JWT_SECRET_FALLBACK = 'g18_pccc_jwt_secret_key_change_me_in_production';

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        secret:
          configService.get<string>('JWT_SECRET') ?? JWT_SECRET_FALLBACK,
      }),
      inject: [ConfigService],
    }),
  ],
  providers: [StorageService, MinioStorageDriver, LocalStorageDriver],
  controllers: [StorageController],
  exports: [StorageService],
})
export class StorageModule {}
