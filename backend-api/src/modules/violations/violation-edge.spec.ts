import { BadRequestException, ForbiddenException } from '@nestjs/common';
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
import { ViolationEvidenceService } from './violation-evidence.service';
import { ViolationResolveService } from './violation-resolve.service';
import { ViolationsService } from './violations.service';

const makeUser = (
  role: RoleCode, id: string, areaCode: string | null = null,
): AuthenticatedUser => ({
  id, role, areaCode, email: `${id}@pccc.gov.vn`, fullName: id,
});

const fixedNow = new Date('2026-12-20T10:00:00.000Z');
const inspectorQ1 = makeUser(RoleCode.INSPECTOR, 'insp-q1', 'Quận 1');
const leaderQ7 = makeUser(RoleCode.LEADER, 'lead-q7', 'Quận 7');
const ownerUser = makeUser(RoleCode.OWNER, 'owner-1');

const makeViolation = (status: string, district = 'Quận 1') => ({
  id: 'v-1', facilityId: 'fac-1', inspectionId: 'ins-1', status,
  facility: {
    id: 'fac-1', code: 'CS-01', name: 'Cơ sở mẫu', district,
    ownerUserId: 'owner-1', assignedInspectorId: null, deletedAt: null, riskScore: 66,
  },
  evidences: [],
});

describe('Module violations - ca biên nghiệm thu, minh chứng, quá hạn và sự cố', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(fixedNow);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('ViolationResolveService - biên verifyResolve', () => {
    let service: ViolationResolveService;
    let prisma: {
      violation: { findUnique: jest.Mock; updateMany: jest.Mock; findUniqueOrThrow: jest.Mock };
      $transaction: jest.Mock;
    };
    let audit: { createLog: jest.Mock };

    beforeEach(() => {
      prisma = {
        violation: {
          findUnique: jest.fn().mockResolvedValue(makeViolation('FIXING')),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'v-1', status: 'OPEN' }),
        },
        $transaction: jest.fn(),
      };
      audit = { createLog: jest.fn().mockResolvedValue(null) };
      service = new ViolationResolveService(
        prisma as unknown as PrismaService,
        audit as unknown as AuditService,
        { recalculateFacilityRisk: jest.fn() } as unknown as RiskService,
      );
    });

    it('REJECTED với reviewNote toàn khoảng trắng -> 400 và không chạm DB', async () => {
      await expect(
        service.verifyResolve(inspectorQ1, 'v-1', { decision: 'REJECTED', reviewNote: '   ' }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.violation.findUnique).not.toHaveBeenCalled();
      expect(prisma.violation.updateMany).not.toHaveBeenCalled();
      expect(audit.createLog).not.toHaveBeenCalled();
    });

    it('REJECTED khi updateMany trả count = 0 -> 400 và không ghi audit', async () => {
      prisma.violation.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.verifyResolve(inspectorQ1, 'v-1', {
          decision: 'REJECTED', reviewNote: 'Ảnh không rõ thiết bị',
        }),
      ).rejects.toThrow('Vi phạm đã được xử lý hoặc không ở trạng thái FIXING');
      expect(prisma.violation.findUniqueOrThrow).not.toHaveBeenCalled();
      expect(audit.createLog).not.toHaveBeenCalled();
    });

    it.each(['OVERDUE', 'RESOLVED'])(
      'nghiệm thu khi vi phạm đang ở trạng thái %s -> 400',
      async (status) => {
        prisma.violation.findUnique.mockResolvedValue(makeViolation(status));
        await expect(
          service.verifyResolve(inspectorQ1, 'v-1', { decision: 'APPROVED' }),
        ).rejects.toThrow('Chỉ nghiệm thu vi phạm đang ở trạng thái FIXING');
        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(audit.createLog).not.toHaveBeenCalled();
      },
    );

    it('INSPECTOR và LEADER ngoài địa bàn gọi verifyResolve -> 403', async () => {
      prisma.violation.findUnique.mockResolvedValue(makeViolation('FIXING', 'Bình Tân'));
      await expect(
        service.verifyResolve(inspectorQ1, 'v-1', { decision: 'APPROVED' }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.verifyResolve(leaderQ7, 'v-1', { decision: 'APPROVED' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('ViolationEvidenceService - biên uploadEvidence', () => {
    let service: ViolationEvidenceService;
    let prisma: { violation: { findUnique: jest.Mock }; $transaction: jest.Mock };
    let tx: {
      violationEvidence: { create: jest.Mock };
      violation: {
        findUnique: jest.Mock;
        updateMany: jest.Mock;
        findUniqueOrThrow: jest.Mock;
      };
    };
    let localDriver: { put: jest.Mock; createReadUrl: jest.Mock; remove: jest.Mock };
    let audit: { createLog: jest.Mock };

    const validJpg = {
      originalname: 'minh-chung.jpg', mimetype: 'image/jpeg', size: 6,
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
    } as Express.Multer.File;

    beforeEach(() => {
      tx = {
        violationEvidence: {
          create: jest.fn().mockImplementation(async (args: { data: Record<string, unknown> }) => ({
            id: 'ev-1', ...args.data,
            uploadedBy: { id: 'insp-q1', fullName: 'Cán bộ Q1' }, createdAt: fixedNow,
          })),
        },
        violation: {
          findUnique: jest.fn().mockResolvedValue({ status: 'OPEN' }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'v-1', status: 'FIXING' }),
        },
      };
      prisma = {
        violation: { findUnique: jest.fn() },
        $transaction: jest.fn().mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx)),
      };
      localDriver = {
        put: jest.fn().mockResolvedValue(undefined),
        createReadUrl: jest.fn().mockResolvedValue('http://localhost:3000/api/storage/local/tok'),
        remove: jest.fn().mockResolvedValue(undefined),
      };
      const config = {
        get: jest.fn((key: string) => (key === 'STORAGE_DRIVER' ? 'local' : undefined)),
      } as unknown as ConfigService;
      const realStorage = new StorageService(
        config,
        {} as unknown as MinioStorageDriver,
        localDriver as unknown as LocalStorageDriver,
      );
      audit = { createLog: jest.fn().mockResolvedValue(null) };
      service = new ViolationEvidenceService(
        prisma as unknown as PrismaService, realStorage, audit as unknown as AuditService,
      );
    });

    it('nộp thêm ảnh khi vi phạm đang FIXING -> hợp lệ và giữ FIXING', async () => {
      prisma.violation.findUnique.mockResolvedValue(makeViolation('FIXING'));
      tx.violation.updateMany.mockResolvedValue({ count: 0 });
      const res = await service.uploadEvidence(ownerUser, 'v-1', validJpg, { note: 'Ảnh bổ sung' });

      expect(res.violationStatus).toBe('FIXING');
      expect(tx.violationEvidence.create).toHaveBeenCalledTimes(1);
      expect(audit.createLog).toHaveBeenCalledWith(
        expect.objectContaining({ beforeData: { status: 'FIXING' } }),
      );
    });

    it('vi phạm đã RESOLVED -> 400 và không lưu tệp', async () => {
      prisma.violation.findUnique.mockResolvedValue(makeViolation('RESOLVED'));
      await expect(service.uploadEvidence(ownerUser, 'v-1', validJpg, {})).rejects.toThrow(
        'Vi phạm đã được khắc phục, không thể nộp thêm ảnh',
      );
      expect(localDriver.put).not.toHaveBeenCalled();
    });

    it('tệp upload là undefined -> 400 Tệp rỗng và không ghi DB', async () => {
      prisma.violation.findUnique.mockResolvedValue(makeViolation('OPEN'));
      const missingFile = undefined as unknown as Express.Multer.File;
      await expect(service.uploadEvidence(ownerUser, 'v-1', missingFile, {})).rejects.toThrow(
        'Tệp rỗng',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('INSPECTOR đúng địa bàn nộp ảnh minh chứng -> hợp lệ', async () => {
      prisma.violation.findUnique.mockResolvedValue(makeViolation('OPEN', 'Quận 1'));
      const res = await service.uploadEvidence(inspectorQ1, 'v-1', validJpg, {}, '10.0.0.5');

      expect(res.violationStatus).toBe('FIXING');
      expect(tx.violationEvidence.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            uploadedByRole: RoleCode.INSPECTOR, accessLevel: 'OFFICER_AND_OWNER',
          }),
        }),
      );
      expect(audit.createLog).toHaveBeenCalledTimes(1);
    });
  });

  describe('ViolationsService.markOverdue & findOne', () => {
    it('findOne gọi markOverdue; deadline=now, FIXING và RESOLVED không bị OVERDUE', async () => {
      const rows = [
        { id: 'v-past', status: 'OPEN', deadline: new Date('2026-12-20T09:59:59.999Z') },
        { id: 'v-eq', status: 'OPEN', deadline: new Date('2026-12-20T10:00:00.000Z') },
        { id: 'v-fix', status: 'FIXING', deadline: new Date('2026-12-19T00:00:00.000Z') },
        { id: 'v-res', status: 'RESOLVED', deadline: new Date('2026-12-18T00:00:00.000Z') },
      ];
      const updateMany = jest.fn().mockImplementation(
        async (args: {
          where: { status: string; deadline: { lt: Date } };
          data: { status: string };
        }) => {
          let count = 0;
          for (const row of rows) {
            if (row.status === args.where.status && row.deadline < args.where.deadline.lt) {
              row.status = args.data.status;
              count += 1;
            }
          }
          return { count };
        },
      );
      const service = new ViolationsService(
        {
          violation: {
            updateMany,
            findUnique: jest.fn().mockResolvedValue(makeViolation('OVERDUE')),
          },
        } as unknown as PrismaService,
        { getPresignedUrl: jest.fn() } as unknown as StorageService,
      );

      await service.findOne(inspectorQ1, 'v-1');

      expect(updateMany).toHaveBeenCalledWith({
        where: { status: 'OPEN', deadline: { lt: fixedNow } },
        data: { status: 'OVERDUE' },
      });
      expect(rows.map((r) => [r.id, r.status])).toEqual([
        ['v-past', 'OVERDUE'], ['v-eq', 'OPEN'], ['v-fix', 'FIXING'], ['v-res', 'RESOLVED'],
      ]);
    });
  });

  describe('IncidentsService - biên occurredAt và description', () => {
    it('occurredAt đúng bằng now -> hợp lệ; description khoảng trắng -> 400', async () => {
      const tx = { incident: { create: jest.fn().mockResolvedValue({ id: 'inc-1' }) } };
      const prisma = {
        facility: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'fac-1', district: 'Quận 1', ownerUserId: 'owner-1',
            assignedInspectorId: null, deletedAt: null,
            riskScore: 50, riskLevel: RiskLevelCode.MEDIUM,
          }),
        },
        $transaction: jest.fn().mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx)),
      };
      const service = new IncidentsService(
        prisma as unknown as PrismaService,
        { createLog: jest.fn().mockResolvedValue(null) } as unknown as AuditService,
        { recalculateFacilityRisk: jest.fn() } as unknown as RiskService,
      );

      const res = await service.create(inspectorQ1, {
        facilityId: 'fac-1', incidentType: 'ELECTRICAL',
        occurredAt: fixedNow.toISOString(), description: 'Chập bảng điện tầng 1',
      });
      expect(res.incident.id).toBe('inc-1');

      await expect(
        service.create(inspectorQ1, {
          facilityId: 'fac-1', incidentType: 'ELECTRICAL', description: '   \t  ',
        }),
      ).rejects.toThrow('Mô tả sự cố không được để trống');
    });
  });
});
