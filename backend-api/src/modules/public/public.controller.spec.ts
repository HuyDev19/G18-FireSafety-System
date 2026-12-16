import { GUARDS_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { PublicController } from './public.controller';
import { PublicRateLimitGuard } from './public-rate-limit.guard';

describe('PublicController metadata', () => {
  it('marks controller as @Public() and protected by PublicRateLimitGuard', () => {
    const isPublic = Reflect.getMetadata(IS_PUBLIC_KEY, PublicController);
    const guards = Reflect.getMetadata(GUARDS_METADATA, PublicController) as unknown[];

    expect(isPublic).toBe(true);
    expect(guards).toContain(PublicRateLimitGuard);
  });
});
