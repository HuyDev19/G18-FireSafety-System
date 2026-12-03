import {
  assertFacilityInScope,
  isScopedLeader,
  leaderDistrictFilter,
} from './schedule-scope';
import { RoleCode } from '@prisma/client';
import { ForbiddenException } from '@nestjs/common';

const makeUser = (overrides: Partial<{ role: RoleCode; areaCode: string | null }> = {}) => ({
  id: 'user-1',
  email: 'user@pccc.gov.vn',
  role: overrides.role ?? RoleCode.ADMIN,
  areaCode: overrides.areaCode ?? null,
  fullName: 'Người dùng',
});

describe('schedule-scope', () => {
  describe('isScopedLeader', () => {
    it('LEADER có areaCode không phải ALL -> true', () => {
      expect(isScopedLeader(makeUser({ role: RoleCode.LEADER, areaCode: 'Quận 1' }))).toBe(true);
    });
    it('LEADER areaCode ALL -> false', () => {
      expect(isScopedLeader(makeUser({ role: RoleCode.LEADER, areaCode: 'ALL' }))).toBe(false);
    });
    it('LEADER areaCode rỗng -> false', () => {
      expect(isScopedLeader(makeUser({ role: RoleCode.LEADER, areaCode: null }))).toBe(false);
    });
    it('ADMIN -> false', () => {
      expect(isScopedLeader(makeUser({ role: RoleCode.ADMIN }))).toBe(false);
    });
    it('INSPECTOR -> false', () => {
      expect(isScopedLeader(makeUser({ role: RoleCode.INSPECTOR }))).toBe(false);
    });
  });

  describe('leaderDistrictFilter', () => {
    it('LEADER scoped -> district.in chứa các quận', () => {
      const filter = leaderDistrictFilter(makeUser({ role: RoleCode.LEADER, areaCode: 'Quận 1, Quận 3' }));
      expect(filter).toEqual({ district: { in: ['Quận 1', 'Quận 3'] } });
    });
    it('LEADER ALL -> {}', () => {
      expect(leaderDistrictFilter(makeUser({ role: RoleCode.LEADER, areaCode: 'ALL' }))).toEqual({});
    });
    it('ADMIN -> {}', () => {
      expect(leaderDistrictFilter(makeUser({ role: RoleCode.ADMIN }))).toEqual({});
    });
  });

  describe('assertFacilityInScope', () => {
    it('LEADER Quận 1 + cơ sở Quận 3 -> Forbidden', () => {
      expect(() =>
        assertFacilityInScope(makeUser({ role: RoleCode.LEADER, areaCode: 'Quận 1' }), 'Quận 3'),
      ).toThrow(/Bạn không có quyền thao tác lịch kiểm tra của cơ sở ngoài địa bàn phụ trách/);
    });

    it('LEADER Quận 1 + cơ sở Quận 1 -> không ném', () => {
      expect(() =>
        assertFacilityInScope(makeUser({ role: RoleCode.LEADER, areaCode: 'Quận 1' }), 'Quận 1'),
      ).not.toThrow();
    });

    it('LEADER Quận 1 + cơ sở Quận 10 -> Forbidden (so khớp chính xác)', () => {
      expect(() =>
        assertFacilityInScope(makeUser({ role: RoleCode.LEADER, areaCode: 'Quận 1' }), 'Quận 10'),
      ).toThrow(ForbiddenException);
    });

    it('LEADER ALL + bất kỳ district -> không ném', () => {
      expect(() =>
        assertFacilityInScope(makeUser({ role: RoleCode.LEADER, areaCode: 'ALL' }), 'Quận 3'),
      ).not.toThrow();
    });

    it('LEADER areaCode null + bất kỳ district -> không ném', () => {
      expect(() =>
        assertFacilityInScope(makeUser({ role: RoleCode.LEADER, areaCode: null }), 'Quận 3'),
      ).not.toThrow();
    });

    it('ADMIN + bất kỳ district -> không ném', () => {
      expect(() =>
        assertFacilityInScope(makeUser({ role: RoleCode.ADMIN }), 'Quận 3'),
      ).not.toThrow();
    });

    it('INSPECTOR + bất kỳ district -> không ném', () => {
      expect(() =>
        assertFacilityInScope(makeUser({ role: RoleCode.INSPECTOR }), 'Quận 3'),
      ).not.toThrow();
    });
  });
});
