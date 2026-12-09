import {
  assertFacilityInScope,
  isScopedLeader,
  leaderDistrictFilter,
} from './inspection-scope';
import { RoleCode } from '@prisma/client';
import { ForbiddenException } from '@nestjs/common';

const makeUser = (overrides: Partial<{ role: RoleCode; areaCode: string | null }> = {}) => ({
  id: 'user-1',
  email: 'user@pccc.gov.vn',
  role: overrides.role ?? RoleCode.ADMIN,
  areaCode: overrides.areaCode ?? null,
  fullName: 'Người dùng',
});

describe('inspection-scope', () => {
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
      const user = makeUser({ role: RoleCode.LEADER, areaCode: 'Quận 1, Quận 3' });
      const filter = leaderDistrictFilter(user);
      expect(filter).toEqual({ district: { in: ['Quận 1', 'Quận 3'] } });
    });
    it('LEADER ALL -> {}', () => {
      const user = makeUser({ role: RoleCode.LEADER, areaCode: 'ALL' });
      expect(leaderDistrictFilter(user)).toEqual({});
    });
    it('ADMIN -> {}', () => {
      const user = makeUser({ role: RoleCode.ADMIN });
      expect(leaderDistrictFilter(user)).toEqual({});
    });
  });

  describe('assertFacilityInScope', () => {
    it('LEADER Quận 1 + cơ sở Quận 3 -> Forbidden', () => {
      const user = makeUser({ role: RoleCode.LEADER, areaCode: 'Quận 1' });
      expect(() =>
        assertFacilityInScope(user, 'Quận 3'),
      ).toThrow(/không có quyền thao tác biên bản/);
    });

    it('LEADER Quận 1 + cơ sở Quận 1 -> không ném', () => {
      const user = makeUser({ role: RoleCode.LEADER, areaCode: 'Quận 1' });
      expect(() =>
        assertFacilityInScope(user, 'Quận 1'),
      ).not.toThrow();
    });

    it('LEADER Quận 1 + cơ sở Quận 10 -> Forbidden (so khớp chính xác)', () => {
      const user = makeUser({ role: RoleCode.LEADER, areaCode: 'Quận 1' });
      expect(() => assertFacilityInScope(user, 'Quận 10'))
        .toThrow(ForbiddenException);
    });

    it('LEADER ALL + bất kỳ district -> không ném', () => {
      const user = makeUser({ role: RoleCode.LEADER, areaCode: 'ALL' });
      expect(() => assertFacilityInScope(user, 'Quận 3')).not.toThrow();
    });

    it('LEADER areaCode null + bất kỳ district -> không ném', () => {
      const user = makeUser({ role: RoleCode.LEADER, areaCode: null });
      expect(() => assertFacilityInScope(user, 'Quận 3')).not.toThrow();
    });

    it('ADMIN + bất kỳ district -> không ném', () => {
      const user = makeUser({ role: RoleCode.ADMIN });
      expect(() => assertFacilityInScope(user, 'Quận 3')).not.toThrow();
    });

    it('INSPECTOR + bất kỳ district -> không ném', () => {
      const user = makeUser({ role: RoleCode.INSPECTOR });
      expect(() => assertFacilityInScope(user, 'Quận 3')).not.toThrow();
    });
  });
});
