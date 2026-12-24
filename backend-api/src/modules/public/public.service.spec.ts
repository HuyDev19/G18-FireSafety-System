import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RiskLevelCode } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { buildInspectionHash } from '../inspections/inspection-rules';
import { PublicService } from './public.service';

describe('PublicService (FR-16 Public Lookup & PC03 QR Verification)', () => {
  let service: PublicService;

  const mockPrisma = {
    facility: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
    },
    inspection: {
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PublicService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<PublicService>(PublicService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findFacilities', () => {
    it('returns sanitized public fields without owner PII and computes complianceStatus', async () => {
      const inspectedDate = new Date('2026-12-01T10:00:00.000Z');
      const rows = [
        {
          id: 'fac-1',
          code: 'CS-HCM-Q1-001',
          name: 'Khách sạn Rex',
          address: '141 Nguyễn Huệ',
          ward: 'Bến Nghé',
          district: 'Quận 1',
          latitude: 10.775,
          longitude: 106.701,
          riskLevel: RiskLevelCode.MEDIUM,
          lastInspectedAt: inspectedDate,
          facilityType: { name: 'Khách sạn' },
          _count: { violations: 1, inspections: 1 },
        },
        {
          id: 'fac-2',
          code: 'CS-HCM-Q1-002',
          name: 'Chung cư Sunrise',
          address: '23 Nguyễn Hữu Thọ',
          ward: 'Tân Hưng',
          district: 'Quận 7',
          latitude: 10.74,
          longitude: 106.7,
          riskLevel: RiskLevelCode.LOW,
          lastInspectedAt: inspectedDate,
          facilityType: { name: 'Chung cư' },
          _count: { violations: 0, inspections: 1 },
        },
        {
          id: 'fac-3',
          code: 'CS-HCM-Q1-003',
          name: 'Kho mới xây',
          address: '12 Đường 8',
          ward: 'Bình An',
          district: 'TP. Thủ Đức',
          latitude: 10.8,
          longitude: 106.73,
          riskLevel: RiskLevelCode.LOW,
          lastInspectedAt: null,
          facilityType: { name: 'Kho hàng' },
          _count: { violations: 0, inspections: 0 },
        },
      ];

      mockPrisma.$transaction.mockResolvedValue([rows, 3]);

      const result = await service.findFacilities({ page: 1, limit: 20, search: 'Rex' });

      expect(result.meta).toEqual({ page: 1, limit: 20, total: 3, totalPages: 1 });
      expect(result.data).toHaveLength(3);
      expect(result.data[0].complianceStatus).toBe('NEEDS_REMEDIATION');
      expect(result.data[1].complianceStatus).toBe('COMPLIANT');
      expect(result.data[2].complianceStatus).toBe('UNINSPECTED');

      // Kiểm tra tuyệt đối không lộ dữ liệu nhạy cảm / PII
      const first = result.data[0] as unknown as Record<string, unknown>;
      expect(first.ownerName).toBeUndefined();
      expect(first.ownerPhone).toBeUndefined();
      expect(first.ownerEmail).toBeUndefined();
      expect(first.ownerUserId).toBeUndefined();
      expect(first.assignedInspectorId).toBeUndefined();

      // Kiểm tra query search không tìm theo ownerPhone/ownerEmail
      const findManyArg = mockPrisma.facility.findMany.mock.calls[0][0];
      expect(JSON.stringify(findManyArg.where)).not.toContain('ownerPhone');
      expect(JSON.stringify(findManyArg.where)).not.toContain('ownerEmail');
      expect(JSON.stringify(findManyArg.where)).not.toContain('ownerName');
    });

    it('applies complianceStatus=NEEDS_REMEDIATION filter correctly', async () => {
      mockPrisma.$transaction.mockResolvedValue([[], 0]);

      await service.findFacilities({
        page: 1,
        limit: 20,
        complianceStatus: 'NEEDS_REMEDIATION',
      });

      const findManyArg = mockPrisma.facility.findMany.mock.calls[0][0];
      expect(JSON.stringify(findManyArg.where)).toContain('OPEN');
      expect(JSON.stringify(findManyArg.where)).toContain('FIXING');
      expect(JSON.stringify(findManyArg.where)).toContain('OVERDUE');
    });

    it('matches district without administrative prefix (e.g. Quận Bình Tân -> Bình Tân)', async () => {
      mockPrisma.$transaction.mockResolvedValue([[], 0]);

      await service.findFacilities({
        page: 1,
        limit: 20,
        district: 'Quận Bình Tân',
      });

      const findManyArg = mockPrisma.facility.findMany.mock.calls[0][0];
      expect(findManyArg.where).toEqual({
        AND: [
          { deletedAt: null },
          {
            OR: [
              { district: { equals: 'Quận Bình Tân', mode: 'insensitive' } },
              { district: { contains: 'Bình Tân', mode: 'insensitive' } },
            ],
          },
        ],
      });
    });

    it('uses exact match for numbered districts so Quận 1 does not match Quận 10', async () => {
      mockPrisma.$transaction.mockResolvedValue([[], 0]);

      await service.findFacilities({
        page: 1,
        limit: 20,
        district: 'Quận 1',
      });

      const findManyArg = mockPrisma.facility.findMany.mock.calls[0][0];
      expect(findManyArg.where).toEqual({
        AND: [
          { deletedAt: null },
          {
            OR: [
              { district: { equals: 'Quận 1', mode: 'insensitive' } },
              { district: { equals: '1', mode: 'insensitive' } },
            ],
          },
        ],
      });
    });

    it('collapses extra whitespace in numbered districts (e.g. Quận  1 -> Quận 1 / 1)', async () => {
      mockPrisma.$transaction.mockResolvedValue([[], 0]);

      await service.findFacilities({
        page: 1,
        limit: 20,
        district: '  Quận   1  ',
      });

      const findManyArg = mockPrisma.facility.findMany.mock.calls[0][0];
      expect(findManyArg.where).toEqual({
        AND: [
          { deletedAt: null },
          {
            OR: [
              { district: { equals: 'Quận 1', mode: 'insensitive' } },
              { district: { equals: '1', mode: 'insensitive' } },
            ],
          },
        ],
      });
    });

    it('supports numeric-only district input without matching Quận 10', async () => {
      mockPrisma.$transaction.mockResolvedValue([[], 0]);

      await service.findFacilities({
        page: 1,
        limit: 20,
        district: '1',
      });

      const findManyArg = mockPrisma.facility.findMany.mock.calls[0][0];
      expect(findManyArg.where).toEqual({
        AND: [
          { deletedAt: null },
          {
            OR: [
              { district: { equals: '1', mode: 'insensitive' } },
              { district: { equals: 'Quận 1', mode: 'insensitive' } },
            ],
          },
        ],
      });
    });

    it('supports both TP. Thủ Đức and TP.Thủ Đức without space after dot', async () => {
      mockPrisma.$transaction.mockResolvedValue([[], 0]);

      await service.findFacilities({
        page: 1,
        limit: 20,
        district: 'TP.Thủ Đức',
      });

      await service.findFacilities({
        page: 1,
        limit: 20,
        district: 'TP. Thủ Đức',
      });

      expect(mockPrisma.facility.findMany.mock.calls[0][0].where).toEqual({
        AND: [
          { deletedAt: null },
          {
            OR: [
              { district: { equals: 'TP.Thủ Đức', mode: 'insensitive' } },
              { district: { contains: 'Thủ Đức', mode: 'insensitive' } },
            ],
          },
        ],
      });

      expect(mockPrisma.facility.findMany.mock.calls[1][0].where).toEqual({
        AND: [
          { deletedAt: null },
          {
            OR: [
              { district: { equals: 'TP. Thủ Đức', mode: 'insensitive' } },
              { district: { contains: 'Thủ Đức', mode: 'insensitive' } },
            ],
          },
        ],
      });
    });
  });

  describe('findFacilityById', () => {
    it('throws NotFoundException when facility does not exist or is soft-deleted', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue(null);

      await expect(service.findFacilityById('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('verifyPc03ByHash', () => {
    it('throws BadRequestException when pdfHash is missing or blank', async () => {
      await expect(service.verifyPc03ByHash(undefined)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.verifyPc03ByHash('   ')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('returns INVALID_FORMAT when pdfHash is not a 64-char SHA-256 hex string', async () => {
      const result = await service.verifyPc03ByHash('invalid-short-hash');

      expect(result.valid).toBe(false);
      expect(result.verificationStatus).toBe('INVALID_FORMAT');
      expect(result.inspection).toBeNull();
      expect(mockPrisma.inspection.findFirst).not.toHaveBeenCalled();
    });

    it('returns NOT_FOUND when forged hash does not match any approved PC03 inspection', async () => {
      const forgedHash = 'a'.repeat(64);
      mockPrisma.inspection.findFirst.mockResolvedValue(null);

      const result = await service.verifyPc03ByHash(forgedHash.toUpperCase());

      expect(result.valid).toBe(false);
      expect(result.verificationStatus).toBe('NOT_FOUND');
      expect(result.pdfHash).toBe(forgedHash);
      expect(result.inspection).toBeNull();
      expect(mockPrisma.inspection.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            pdfHash: forgedHash,
            status: 'APPROVED',
            facility: { deletedAt: null },
          },
        }),
      );
    });

    it('returns TAMPERED when stored pdfHash does not match recomputed buildInspectionHash', async () => {
      const approvedAt = new Date('2026-12-10T09:00:00.000Z');
      const items = [
        { criteriaId: 'crit-1', result: 'PASS', note: null },
      ];
      const realHash = buildInspectionHash({
        id: 'insp-1',
        approvedAt: approvedAt.toISOString(),
        facilityId: 'fac-1',
        scheduleId: 'sch-1',
        conclusion: 'Đạt yêu cầu',
        items,
      });

      // Giả lập dữ liệu item trong DB bị sửa sau khi ký
      mockPrisma.inspection.findFirst.mockResolvedValue({
        id: 'insp-1',
        scheduleId: 'sch-1',
        facilityId: 'fac-1',
        status: 'APPROVED',
        result: 'PASSED',
        score: 100,
        conclusion: 'Đạt yêu cầu',
        startedAt: new Date('2026-12-10T08:00:00.000Z'),
        finishedAt: new Date('2026-12-10T08:45:00.000Z'),
        approvedAt,
        pdfHash: realHash,
        parentAgencyName: 'CÔNG AN TP. HỒ CHÍ MINH',
        inspectingAgencyName: 'PHÒNG CẢNH SÁT PCCC VÀ CNCH',
        inspector: { fullName: 'Trung úy Nguyễn Hoàng Long' },
        approvedBy: { fullName: 'Đại tá Trần Văn Dũng' },
        facility: {
          id: 'fac-1',
          code: 'CS-HCM-Q1-001',
          name: 'Công ty Nhựa Duy Tân',
          address: '298 Hồ Học Lãm',
          ward: 'An Lạc',
          district: 'Bình Tân',
          facilityType: { name: 'Nhà xưởng, Kho sản xuất' },
        },
        items: [{ criteriaId: 'crit-1', result: 'FAIL', note: 'Bị sửa trái phép' }],
      });

      const result = await service.verifyPc03ByHash(realHash);

      expect(result.valid).toBe(false);
      expect(result.verificationStatus).toBe('TAMPERED');
      expect(result.inspection).toBeNull();
    });

    it('returns VALID with sanitized public inspection summary when pdfHash matches and passes integrity check', async () => {
      const approvedAt = new Date('2026-12-10T09:00:00.000Z');
      const items = [
        { criteriaId: 'crit-2', result: 'FAIL', note: 'Bình hết áp' },
        { criteriaId: 'crit-1', result: 'PASS', note: null },
      ];
      const realHash = buildInspectionHash({
        id: 'insp-1',
        approvedAt: approvedAt.toISOString(),
        facilityId: 'fac-1',
        scheduleId: 'sch-1',
        conclusion: 'Đạt có điều kiện',
        items,
      });

      mockPrisma.inspection.findFirst.mockResolvedValue({
        id: 'insp-1',
        scheduleId: 'sch-1',
        facilityId: 'fac-1',
        status: 'APPROVED',
        result: 'FAILED',
        score: 85,
        conclusion: 'Đạt có điều kiện',
        startedAt: new Date('2026-12-10T08:00:00.000Z'),
        finishedAt: new Date('2026-12-10T08:45:00.000Z'),
        approvedAt,
        pdfHash: realHash,
        parentAgencyName: 'CÔNG AN TP. HỒ CHÍ MINH',
        inspectingAgencyName: 'PHÒNG CẢNH SÁT PCCC VÀ CNCH',
        inspector: { fullName: 'Trung úy Nguyễn Hoàng Long' },
        approvedBy: { fullName: 'Đại tá Trần Văn Dũng' },
        facility: {
          id: 'fac-1',
          code: 'CS-HCM-BT-001',
          name: 'Công ty Nhựa Duy Tân',
          address: '298 Hồ Học Lãm',
          ward: 'An Lạc',
          district: 'Bình Tân',
          facilityType: { name: 'Nhà xưởng, Kho sản xuất' },
        },
        items,
      });

      const result = await service.verifyPc03ByHash(realHash);

      expect(result.valid).toBe(true);
      expect(result.verificationStatus).toBe('VALID');
      expect(result.pdfHash).toBe(realHash);
      expect((result.inspection as Record<string, unknown>).conclusion).toBeUndefined();
      expect(result.inspection).toEqual(
        expect.objectContaining({
          id: 'insp-1',
          status: 'APPROVED',
          result: 'FAILED',
          score: 85,
          inspectorName: 'Trung úy Nguyễn Hoàng Long',
          approvedByName: 'Đại tá Trần Văn Dũng',
          criteriaSummary: {
            total: 2,
            passCount: 1,
            failCount: 1,
            naCount: 0,
          },
          facility: {
            id: 'fac-1',
            code: 'CS-HCM-BT-001',
            name: 'Công ty Nhựa Duy Tân',
            address: '298 Hồ Học Lãm',
            ward: 'An Lạc',
            district: 'Bình Tân',
            facilityTypeName: 'Nhà xưởng, Kho sản xuất',
          },
        }),
      );
    });
  });
});
