import { Module } from '@nestjs/common';
import { PublicController } from './public.controller';
import { PublicRateLimitGuard } from './public-rate-limit.guard';
import { PublicService } from './public.service';

@Module({
  controllers: [PublicController],
  providers: [PublicService, PublicRateLimitGuard],
  exports: [PublicService],
})
export class PublicModule {}
