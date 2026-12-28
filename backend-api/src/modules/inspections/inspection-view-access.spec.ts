import { ForbiddenException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import {
  assertInspectorCanView,
  PEER_INSPECTION_FORBIDDEN_MSG,
} from './inspection-view-access';

const mkUser = (
  id: string,
  role: RoleCode,
  areaCode: string | null = null,
): AuthenticatedUser => ({
  id,
  role,
  areaCode,
  email: `${id}@pccc.gov.vn`,
  fullName: id,
});

const SCOPE_FORBIDDEN_MSG =
  'Bạn không có quyền truy cập cơ sở ngoài địa bàn phụ trách';

describe('assertInspectorCanView', () => {
  const inspectorQ1 = mkUser('i1', RoleCode.INSPECTOR, 'Quận 1');
  const inspectorAll = mkUser('i-all', RoleCode.INSPECTOR, 'ALL');
  const facQ1 = {
    district: 'Quận 1',
    ownerUserId: 'o1',
    assignedInspectorId: null as string | null,
  };
  const facQ7 = {
    district: 'Quận 7',
    ownerUserId: 'o1',
    assignedInspectorId: null as string | null,
  };
  const allStatuses = ['DRAFT', 'REJECTED', 'SUBMITTED', 'APPROVED'];

  it('chính chủ trong địa bàn -> OK với mọi trạng thái', () => {
    for (const status of allStatuses) {
      expect(() =>
        assertInspectorCanView(inspectorQ1, facQ1, { inspectorId: 'i1', status }),
      ).not.toThrow();
    }
  });

  it('chính chủ ngoài địa bàn -> OK với mọi trạng thái và khi chưa có biên bản', () => {
    for (const status of allStatuses) {
      expect(() =>
        assertInspectorCanView(inspectorQ1, facQ7, { inspectorId: 'i1', status }),
      ).not.toThrow();
    }
    expect(() =>
      assertInspectorCanView(inspectorQ1, facQ7, null, 'i1'),
    ).not.toThrow();
  });

  it('người khác cùng địa bàn -> OK với SUBMITTED và APPROVED', () => {
    for (const status of ['SUBMITTED', 'APPROVED']) {
      expect(() =>
        assertInspectorCanView(inspectorQ1, facQ1, { inspectorId: 'i2', status }),
      ).not.toThrow();
    }
  });

  it('người khác cùng địa bàn -> 403 với DRAFT và REJECTED (đúng thông điệp)', () => {
    for (const status of ['DRAFT', 'REJECTED']) {
      expect(() =>
        assertInspectorCanView(inspectorQ1, facQ1, { inspectorId: 'i2', status }),
      ).toThrow(new ForbiddenException(PEER_INSPECTION_FORBIDDEN_MSG));
    }
  });

  it('người khác ngoài địa bàn -> 403 với APPROVED (thông điệp assertFacilityAccess)', () => {
    expect(() =>
      assertInspectorCanView(
        inspectorQ1,
        facQ7,
        { inspectorId: 'i2', status: 'APPROVED' },
      ),
    ).toThrow(new ForbiddenException(SCOPE_FORBIDDEN_MSG));
  });

  it('người khác ngoài địa bàn nhưng được phân công cơ sở -> OK với APPROVED/SUBMITTED', () => {
    const assignedFac = { ...facQ7, assignedInspectorId: 'i1' };
    for (const status of ['SUBMITTED', 'APPROVED']) {
      expect(() =>
        assertInspectorCanView(inspectorQ1, assignedFac, { inspectorId: 'i2', status }),
      ).not.toThrow();
    }
    expect(() =>
      assertInspectorCanView(inspectorQ1, assignedFac, {
        inspectorId: 'i2',
        status: 'DRAFT',
      }),
    ).toThrow(new ForbiddenException(PEER_INSPECTION_FORBIDDEN_MSG));
  });

  it('areaCode ALL -> OK với APPROVED/SUBMITTED của người khác, vẫn chặn DRAFT', () => {
    for (const status of ['SUBMITTED', 'APPROVED']) {
      expect(() =>
        assertInspectorCanView(inspectorAll, facQ7, { inspectorId: 'i2', status }),
      ).not.toThrow();
    }
    expect(() =>
      assertInspectorCanView(inspectorAll, facQ7, { inspectorId: 'i2', status: 'DRAFT' }),
    ).toThrow(new ForbiddenException(PEER_INSPECTION_FORBIDDEN_MSG));
  });

  it('người khác khi inspection == null (chưa có biên bản) -> 403', () => {
    expect(() =>
      assertInspectorCanView(inspectorQ1, facQ1, null, 'i2'),
    ).toThrow(new ForbiddenException(PEER_INSPECTION_FORBIDDEN_MSG));

    expect(() =>
      assertInspectorCanView(inspectorQ1, facQ7, null, 'i2'),
    ).toThrow(new ForbiddenException(SCOPE_FORBIDDEN_MSG));
  });

  it('role khác INSPECTOR (ADMIN, LEADER, OWNER) -> không ném lỗi', () => {
    const others = [
      mkUser('a1', RoleCode.ADMIN),
      mkUser('l1', RoleCode.LEADER, 'Quận 1'),
      mkUser('o2', RoleCode.OWNER),
    ];
    for (const user of others) {
      expect(() =>
        assertInspectorCanView(user, facQ7, { inspectorId: 'i2', status: 'DRAFT' }),
      ).not.toThrow();
      expect(() => assertInspectorCanView(user, facQ7, null, 'i2')).not.toThrow();
    }
  });
});
