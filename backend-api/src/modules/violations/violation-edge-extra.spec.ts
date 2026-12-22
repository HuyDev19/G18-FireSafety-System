import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RiskLevelCode, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { LocalStorageDriver } from '../../common/storage/local-storage.driver';
import { MinioStorageDriver } from '../../common/storage/minio-storage.driver';
import { StorageService } from '../../common/storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { IncidentsService } from './incidents.service';
import { IncidentType } from './violation-rules';
import { ViolationEvidenceService } from './violation-evidence.service';
import { ViolationResolveService } from './violation-resolve.service';
import { ViolationsService } from './violations.service';

const makeUser = (
  role: RoleCode, id: string, areaCode: string | null = null,
): AuthenticatedUser => ({
  id, role, areaCode, email: `${id}@pccc.gov.vn`, fullName: id,
});

const fixedNow = new Date('2026-12-20T10:00:00.000Z');
const adminUser = makeUser(RoleCode.ADMIN, 'admin-1');
const inspectorQ1 = makeUser(RoleCode.INSPECTOR, 'insp-q1', 'Quận 1');
const ownerA = makeUser(RoleCode.OWNER, 'owner-1');
const ownerB = makeUser(RoleCode.OWNER, 'owner-2');

const validJpg = {
  originalname: 'minh-chung.jpg', mimetype: 'image/jpeg', size: 6,
  buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
} as Express.Multer.File;

const makeViolation = (
  status = 'OPEN',
  overrides: { district?: string; ownerUserId?: string; deletedAt?: Date | null } = {},
) => ({
  id: 'v-1', facilityId: 'fac-1', inspectionId: 'ins-1', status,
  facility: {
    id: 'fac-1', code: 'CS-01', name: 'Cơ sở mẫu',
    district: overrides.district ?? 'Quận 1',
    ownerUserId: overrides.ownerUserId ?? 'owner-1',
    assignedInspectorId: null, deletedAt: overrides.deletedAt ?? null, riskScore: 66,
  },
  evidences: [],
});

function createRealLocalStorage() {
  const localDriver = {
    put: jest.fn().mockResolvedValue(undefined),
    createReadUrl: jest.fn().mockResolvedValue('http://localhost:3000/api/storage/local/tok'),
    remove: jest.fn().mockResolvedValue(undefined),
  };
  const config = {
    get: jest.fn((key: string) => (key === 'STORAGE_DRIVER' ? 'local' : undefined)),
  } as unknown as ConfigService;
  const storage = new StorageService(
    config, {} as unknown as MinioStorageDriver, localDriver as unknown as LocalStorageDriver,
  );
  return { storage, localDriver };
}

function createEvidenceHarness(violationRow: ReturnType<typeof makeViolation>) {
  const { storage, localDriver } = createRealLocalStorage();
  const prisma = {
    violation: { findUnique: jest.fn().mockResolvedValue(violationRow) },
    $transaction: jest.fn(),
  };
  const audit = { createLog: jest.fn().mockResolvedValue(null) };
  const service = new ViolationEvidenceService(
    prisma as unknown as PrismaService, storage, audit as unknown as AuditService,
  );
  return { service, prisma, localDriver, audit };
}

function createResolveHarness(violationRow?: ReturnType<typeof makeViolation>) {
  const prisma = {
    violation: { findUnique: jest.fn().mockResolvedValue(violationRow ?? null) },
    $transaction: jest.fn(),
  };
  const audit = { createLog: jest.fn().mockResolvedValue(null) };
  const risk = { recalculateFacilityRisk: jest.fn() };
  const service = new ViolationResolveService(
    prisma as unknown as PrismaService,
    audit as unknown as AuditService,
    risk as unknown as RiskService,
  );
  return { service, prisma, audit, risk };
}

function createIncidentHarness(facilityResult: Record<string, unknown> | null) {
  const tx = {
    incident: {
      create: jest.fn().mockImplementation(
        async (args: { data: { incidentType: string } }) => ({
          id: 'inc-1', incidentType: args.data.incidentType,
        }),
      ),
    },
  };
  const prisma = {
    facility: { findFirst: jest.fn().mockResolvedValue(facilityResult) },
    $transaction: jest.fn().mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const risk = {
    recalculateFacilityRisk: jest.fn().mockResolvedValue({
      appliedScore: 68, appliedRiskLevel: RiskLevelCode.HIGH,
    }),
  };
  const audit = { createLog: jest.fn().mockResolvedValue(null) };
  const service = new IncidentsService(
    prisma as unknown as PrismaService,
    audit as unknown as AuditService,
    risk as unknown as RiskService,
  );
  return { service, tx, prisma, risk, audit };
}

describe('Module violations - ca biên rollback, IDOR chéo, sự cố và xóa mềm', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(fixedNow);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('1. Rollback tệp khi lưu CSDL thất bại trong uploadEvidence', () => {
    it('đã put tệp nhưng $transaction lỗi -> ném lỗi, xóa đúng key, không audit', async () => {
      const { service, prisma, localDriver, audit } = createEvidenceHarness(makeViolation('OPEN'));
      prisma.$transaction.mockRejectedValue(new Error('Lỗi lưu CSDL'));

      await expect(service.uploadEvidence(ownerA, 'v-1', validJpg, {})).rejects.toThrow(
        'Lỗi lưu CSDL',
      );
      expect(localDriver.put).toHaveBeenCalledTimes(1);
      const uploadedKey = localDriver.put.mock.calls[0][0] as string;
      expect(uploadedKey).toMatch(/^evidences\/[0-9a-f-]{36}\.jpg$/);
      expect(localDriver.remove).toHaveBeenCalledTimes(1);
      expect(localDriver.remove).toHaveBeenCalledWith(uploadedKey);
      expect(audit.createLog).not.toHaveBeenCalled();
    });
  });

  describe('2. Chủ cơ sở khác truy cập chéo (IDOR)', () => {
    it('OWNER B xem chi tiết vi phạm của OWNER A -> 403 ForbiddenException', async () => {
      const { storage } = createRealLocalStorage();
      const prisma = {
        violation: {
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
          findUnique: jest.fn().mockResolvedValue(makeViolation('OPEN')),
        },
      };
      const service = new ViolationsService(prisma as unknown as PrismaService, storage);

      await expect(service.findOne(ownerB, 'v-1')).rejects.toThrow(ForbiddenException);
      await expect(service.findOne(ownerB, 'v-1')).rejects.toThrow(
        'Chủ cơ sở chỉ được xem thông tin cơ sở thuộc sở hữu của mình',
      );
    });

    it('OWNER B nộp ảnh vào vi phạm của OWNER A -> 403, không put/tx/audit', async () => {
      const { service, prisma, localDriver, audit } = createEvidenceHarness(makeViolation('OPEN'));

      await expect(service.uploadEvidence(ownerB, 'v-1', validJpg, {})).rejects.toThrow(
        ForbiddenException,
      );
      expect(localDriver.put).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(audit.createLog).not.toHaveBeenCalled();
    });

    it('OWNER gọi verifyResolve -> 403 và không chạm DB', async () => {
      const { service, prisma, audit } = createResolveHarness();

      await expect(
        service.verifyResolve(ownerB, 'v-1', { decision: 'APPROVED' }),
      ).rejects.toThrow('Chủ cơ sở không có quyền nghiệm thu vi phạm');
      expect(prisma.violation.findUnique).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(audit.createLog).not.toHaveBeenCalled();
    });
  });

  describe('3. Sự cố cháy nổ và sự cố khác (IncidentsService)', () => {
    const activeFacility = {
      id: 'fac-1', district: 'Quận 1', ownerUserId: 'owner-1',
      assignedInspectorId: null, deletedAt: null,
      riskScore: 58, riskLevel: RiskLevelCode.MEDIUM,
    };

    it.each([
      ['now + 1 phút', '2026-12-20T10:01:00.000Z'],
      ['now + 1 ngày', '2026-12-21T10:00:00.000Z'],
    ])('occurredAt tương lai (%s) -> 400, không tạo incident/tính rủi ro', async (_, iso) => {
      const { service, tx, risk, audit } = createIncidentHarness(activeFacility);
      await expect(
        service.create(inspectorQ1, {
          facilityId: 'fac-1', incidentType: 'FIRE', occurredAt: iso, description: 'Sự cố mẫu',
        }),
      ).rejects.toThrow('Thời điểm xảy ra sự cố không được ở tương lai');
      expect(tx.incident.create).not.toHaveBeenCalled();
      expect(risk.recalculateFacilityRisk).not.toHaveBeenCalled();
      expect(audit.createLog).not.toHaveBeenCalled();
    });

    it.each<IncidentType>(['ELECTRICAL', 'LEAK'])(
      'sự cố loại %s -> tạo thành công nhưng KHÔNG gọi recalculateFacilityRisk',
      async (incidentType) => {
        const { service, tx, risk, audit } = createIncidentHarness(activeFacility);
        const res = await service.create(inspectorQ1, {
          facilityId: 'fac-1', incidentType, description: 'Sự cố kỹ thuật',
        });
        expect(res.incident.incidentType).toBe(incidentType);
        expect(res.risk).toBeNull();
        expect(tx.incident.create).toHaveBeenCalledTimes(1);
        expect(risk.recalculateFacilityRisk).not.toHaveBeenCalled();
        expect(audit.createLog).toHaveBeenCalledTimes(1);
      },
    );

    it('sự cố loại FIRE -> gọi recalculateFacilityRisk 1 lần với INCIDENT_REPORTED', async () => {
      const { service, tx, risk } = createIncidentHarness(activeFacility);
      const res = await service.create(inspectorQ1, {
        facilityId: 'fac-1', incidentType: 'FIRE', description: 'Cháy khu vực kho',
      });
      expect(tx.incident.create).toHaveBeenCalledTimes(1);
      expect(risk.recalculateFacilityRisk).toHaveBeenCalledTimes(1);
      expect(risk.recalculateFacilityRisk).toHaveBeenCalledWith(
        'fac-1',
        expect.objectContaining({
          tx, triggerEvent: 'INCIDENT_REPORTED', performedByUserId: 'insp-q1',
        }),
      );
      expect(res.risk).toEqual({
        scoreBefore: 58, scoreAfter: 68,
        levelBefore: RiskLevelCode.MEDIUM, levelAfter: RiskLevelCode.HIGH,
      });
    });
  });

  describe('4. Cơ sở đã bị xóa mềm (deletedAt != null)', () => {
    const deletedAt = new Date('2026-12-01T00:00:00.000Z');

    it.each([
      ['ADMIN', adminUser],
      ['INSPECTOR đúng địa bàn', inspectorQ1],
      ['OWNER đúng cơ sở', ownerA],
    ])('uploadEvidence bởi %s khi cơ sở xóa mềm -> 404, không put/tx/audit', async (_, actor) => {
      const { service, prisma, localDriver, audit } = createEvidenceHarness(
        makeViolation('OPEN', { deletedAt }),
      );
      await expect(service.uploadEvidence(actor, 'v-1', validJpg, {})).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.uploadEvidence(actor, 'v-1', validJpg, {})).rejects.toThrow(
        'Không tìm thấy vi phạm',
      );
      expect(localDriver.put).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(audit.createLog).not.toHaveBeenCalled();
    });

    it('verifyResolve bởi ADMIN trên cơ sở đã xóa mềm -> 404, không tx/risk/audit', async () => {
      const { service, prisma, audit, risk } = createResolveHarness(
        makeViolation('FIXING', { deletedAt }),
      );
      await expect(
        service.verifyResolve(adminUser, 'v-1', { decision: 'APPROVED' }),
      ).rejects.toThrow('Không tìm thấy vi phạm');
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(risk.recalculateFacilityRisk).not.toHaveBeenCalled();
      expect(audit.createLog).not.toHaveBeenCalled();
    });

    it('tạo sự cố cho cơ sở đã xóa mềm (facility.findFirst trả null) -> 404', async () => {
      const { service, prisma, risk, audit } = createIncidentHarness(null);
      await expect(
        service.create(inspectorQ1, {
          facilityId: 'fac-deleted', incidentType: 'FIRE', description: 'Cháy kho cũ',
        }),
      ).rejects.toThrow('Không tìm thấy cơ sở PCCC');
      expect(prisma.facility.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'fac-deleted', deletedAt: null } }),
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(risk.recalculateFacilityRisk).not.toHaveBeenCalled();
      expect(audit.createLog).not.toHaveBeenCalled();
    });
  });
});
