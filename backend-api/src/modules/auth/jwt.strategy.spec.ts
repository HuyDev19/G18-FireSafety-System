import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RoleCode } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy (P0 MFA tempToken rejection)', () => {
  const mockPrisma = {
    user: {
      findFirst: jest.fn(),
    },
  };

  const mockConfig = {
    get: jest.fn((key: string) => (key === 'JWT_SECRET' ? 'test-jwt-secret' : undefined)),
  };

  let strategy: JwtStrategy;

  beforeEach(() => {
    strategy = new JwtStrategy(
      mockConfig as unknown as ConfigService,
      mockPrisma as unknown as PrismaService,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should reject temp MFA token (isTempMfa: true) with UnauthorizedException', async () => {
    await expect(
      strategy.validate({ sub: 'staff-1', isTempMfa: true }),
    ).rejects.toThrow(new UnauthorizedException('Token tạm MFA không được phép truy cập API'));

    expect(mockPrisma.user.findFirst).not.toHaveBeenCalled();
  });

  it('should validate normal access token and return active user', async () => {
    const activeUser = {
      id: 'staff-1',
      email: 'canbo@pccc.gov.vn',
      fullName: 'Cán bộ A',
      role: RoleCode.INSPECTOR,
      areaCode: 'Quận 1',
      isActive: true,
      mustChangePassword: false,
      lockedUntil: null,
    };
    mockPrisma.user.findFirst.mockResolvedValue(activeUser);

    const result = await strategy.validate({
      sub: 'staff-1',
      email: 'canbo@pccc.gov.vn',
      role: RoleCode.INSPECTOR,
      fullName: 'Cán bộ A',
    });

    expect(result).toEqual(activeUser);
  });
});
