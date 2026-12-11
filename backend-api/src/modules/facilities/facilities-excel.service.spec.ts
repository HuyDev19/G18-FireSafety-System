import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RiskLevelCode, RoleCode } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FacilitiesExcelService } from './facilities-excel.service';
import { RiskService } from './risk.service';

async function buildXlsxBuffer(
  rows: Array<Record<string, unknown>>,
  headers?: string[],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Danh_sach_co_so');
  const cols = headers ?? [
    'code',
    'name',
    'facilityTypeCode',
    'address',
    'ward',
    'district',
    'province',
    'areaM2',
    'floors',
    'builtYear',
    'ownerName',
    'ownerPhone',
    'ownerEmail',
    'latitude',
    'longitude',
  ];
  sheet.addRow(cols);
  for (const rowObj of rows) {
    sheet.addRow(cols.map((c) => rowObj[c] ?? ''));
  }
  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

function makeMulterFile(buffer: Buffer, originalname = 'import.xlsx'): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname,
    encoding: '7bit',
    mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    size: buffer.length,
    buffer,
    destination: '',
    filename: originalname,
    path: '',
    stream: null as any,
  };
}

describe('FacilitiesExcelService (FR-13 Excel Template & Import)', () => {
  let service: FacilitiesExcelService;

  const mockPrisma = {
    facilityType: {
      findMany: jest.fn(),
    },
    facility: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockRiskService = {
    recalculateFacilityRisk: jest.fn(),
  };

  const mockAuditService = {
    createLog: jest.fn(),
  };

  const adminUser: AuthenticatedUser = {
    id: 'admin-1',
    email: 'admin@pccc.gov.vn',
    role: RoleCode.ADMIN,
    fullName: 'Quản trị viên',
  };

  const inspectorQ1: AuthenticatedUser = {
    id: 'inspector-q1',
    email: 'cb.q1@pccc.gov.vn',
    role: RoleCode.INSPECTOR,
    areaCode: 'Quận 1, Quận 3',
    fullName: 'Cán bộ Q1',
  };

  const leaderUser: AuthenticatedUser = {
    id: 'leader-1',
    email: 'lanhdao@pccc.gov.vn',
    role: RoleCode.LEADER,
    areaCode: 'ALL',
    fullName: 'Lãnh đạo',
  };

  const sampleFacilityTypes = [
    {
      id: 'ft-karaoke',
      code: 'KARAOKE',
      name: 'Cơ sở Karaoke, Vũ trường, Quán Bar',
      baseRiskScore: 20,
      inspectionIntervalDays: 90,
      requiredEquipments: [{ code: 'EXTINGUISHER', minQuantity: 4 }],
    },
    {
      id: 'ft-hotel',
      code: 'HOTEL',
      name: 'Khách sạn',
      baseRiskScore: 12,
      inspectionIntervalDays: 180,
      requiredEquipments: [],
    },
  ];

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FacilitiesExcelService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: RiskService, useValue: mockRiskService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get(FacilitiesExcelService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('generateImportTemplate', () => {
    it('should generate valid .xlsx buffer with Danh_sach_co_so and Danh_muc_loai_hinh sheets', async () => {
      mockPrisma.facilityType.findMany.mockResolvedValue(sampleFacilityTypes);

      const buffer = await service.generateImportTemplate();
      expect(buffer[0]).toBe(0x50);
      expect(buffer[1]).toBe(0x4b);

      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);

      const dataSheet = workbook.getWorksheet('Danh_sach_co_so');
      const refSheet = workbook.getWorksheet('Danh_muc_loai_hinh');

      expect(dataSheet).toBeDefined();
      expect(refSheet).toBeDefined();
      expect(dataSheet!.rowCount).toBeGreaterThanOrEqual(2);
      expect(refSheet!.rowCount).toBe(3); // 1 header + 2 facility types
    });
  });

  describe('importFromExcel (Validation & Security)', () => {
    it('should forbid LEADER and reject invalid/spoofed files', async () => {
      const dummyFile = makeMulterFile(Buffer.from('not-a-zip'), 'fake.xlsx');

      await expect(service.importFromExcel(leaderUser, dummyFile)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.importFromExcel(adminUser, undefined)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.importFromExcel(adminUser, dummyFile)).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        service.importFromExcel(adminUser, makeMulterFile(Buffer.from('PK\x03\x04'), 'test.csv')),
      ).rejects.toThrow(BadRequestException);
    });

    it('should report detailed row-level errors including IDOR district and duplicate codes in dryRun preview', async () => {
      mockPrisma.facilityType.findMany.mockResolvedValue(sampleFacilityTypes);
      mockPrisma.facility.findMany.mockResolvedValue([{ code: 'CS-EXIST-01' }]);

      const buffer = await buildXlsxBuffer([
        // Row 2: Hợp lệ (địa bàn Quận 1 khớp INSPECTOR, email dạng hyperlink Excel)
        {
          code: '',
          name: 'Karaoke Hợp Lệ Q1',
          facilityTypeCode: 'KARAOKE',
          address: '12 Lê Lợi',
          ward: 'Bến Nghé',
          district: 'Quận 1',
          areaM2: 650,
          floors: 3,
          ownerName: 'Nguyễn Văn A',
          ownerPhone: '0901234567',
          ownerEmail: { text: 'a@example.com', hyperlink: 'mailto:a@example.com' },
          latitude: 10.77,
          longitude: 106.7,
        },
        // Row 3: Sai loại hình + ngoài địa bàn Quận Bình Tân + trùng code DB
        {
          code: 'CS-EXIST-01',
          name: 'Kho Bình Tân',
          facilityTypeCode: 'UNKNOWN_TYPE',
          address: '99 Quốc lộ 1A',
          ward: 'An Lạc',
          district: 'Quận Bình Tân',
          areaM2: -10,
          floors: 0,
          ownerName: 'Trần Văn B',
          ownerPhone: '0909999999',
          latitude: 150,
          longitude: 106.6,
        },
        // Row 4: Trùng code trong chính file với dòng 3 (hoặc dòng mới CS-DUP-01)
        {
          code: 'CS-DUP-01',
          name: 'Khách sạn 1',
          facilityTypeCode: 'HOTEL',
          address: '10 Đồng Khởi',
          ward: 'Bến Nghé',
          district: 'Quận 1',
          areaM2: 400,
          floors: 2,
          ownerName: 'Lê C',
          ownerPhone: '0903333333',
          latitude: 10.77,
          longitude: 106.7,
        },
        // Row 5: Trùng CS-DUP-01
        {
          code: 'CS-DUP-01',
          name: 'Khách sạn 2',
          facilityTypeCode: 'HOTEL',
          address: '11 Đồng Khởi',
          ward: 'Bến Nghé',
          district: 'Quận 1',
          areaM2: 400,
          floors: 2,
          ownerName: 'Lê D',
          ownerPhone: '0904444444',
          latitude: 10.77,
          longitude: 106.7,
        },
      ]);

      const preview = await service.importFromExcel(inspectorQ1, makeMulterFile(buffer), {
        dryRun: true,
      });

      expect(preview.dryRun).toBe(true);
      expect(preview.imported).toBe(false);
      expect(preview.totalRows).toBe(4);
      expect(preview.validCount).toBe(2); // Row 2 and Row 4
      expect(preview.invalidCount).toBe(2); // Row 3 and Row 5
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();

      expect(preview.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ row: 3, field: 'code' }),
          expect.objectContaining({ row: 3, field: 'facilityTypeCode' }),
          expect.objectContaining({ row: 3, field: 'district' }),
          expect.objectContaining({ row: 3, field: 'areaM2' }),
          expect.objectContaining({ row: 3, field: 'floors' }),
          expect.objectContaining({ row: 3, field: 'latitude' }),
          expect.objectContaining({ row: 5, field: 'code' }),
        ]),
      );

      // dryRun=false must reject when errors exist
      await expect(
        service.importFromExcel(inspectorQ1, makeMulterFile(buffer), { dryRun: false }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should commit valid rows inside transaction, round-trip template headers, recalculate risk, and write AuditLog', async () => {
      mockPrisma.facilityType.findMany.mockResolvedValue(sampleFacilityTypes);
      mockPrisma.facility.findMany.mockResolvedValue([]);

      // Round-trip: generate real template, append a second valid row, then upload it!
      const templateBuf = await service.generateImportTemplate();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(templateBuf as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
      const sheet = workbook.getWorksheet('Danh_sach_co_so')!;
      sheet.addRow([
        'CS-CUSTOM-01',
        'Khách sạn G18 Excel',
        'HOTEL',
        '20 Lê Lợi',
        'Bến Nghé',
        'Quận 1',
        'TP. Hồ Chí Minh',
        800,
        4,
        2022,
        'Phạm Văn E',
        '0911223344',
        'hotel@example.com',
        10.775,
        106.701,
      ]);
      const editedBuf = Buffer.from(await workbook.xlsx.writeBuffer());

      const txCreate = jest
        .fn()
        .mockResolvedValueOnce({ id: 'fac-1', code: 'CS-HCM-0041', name: 'Sample' })
        .mockResolvedValueOnce({ id: 'fac-2', code: 'CS-CUSTOM-01', name: 'Khách sạn G18 Excel' });

      mockPrisma.$transaction.mockImplementation(async (callback: any) => {
        return callback({
          facility: {
            count: jest.fn().mockResolvedValue(40),
            findUnique: jest.fn().mockResolvedValue(null),
            create: txCreate,
          },
        });
      });

      mockRiskService.recalculateFacilityRisk.mockResolvedValue({
        score: 55,
        riskLevel: RiskLevelCode.MEDIUM,
        breakdown: { typeScore: 20, scaleScore: 10, equipmentScore: 25, historyScore: 0 },
        appliedScore: 55,
        appliedRiskLevel: RiskLevelCode.MEDIUM,
        overriddenPreserved: false,
      });

      const result = await service.importFromExcel(adminUser, makeMulterFile(editedBuf), {
        dryRun: false,
        ipAddress: '127.0.0.1',
      });

      expect(result.imported).toBe(true);
      expect(result.importedCount).toBe(2);
      expect(txCreate).toHaveBeenCalledTimes(2);
      expect(mockRiskService.recalculateFacilityRisk).toHaveBeenCalledTimes(2);
      expect(mockAuditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'IMPORT_FACILITIES_EXCEL',
          entity: 'FACILITY',
          userId: 'admin-1',
          ipAddress: '127.0.0.1',
        }),
      );
    });
  });
});
