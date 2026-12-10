import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { isAreaAllowed, normalizeNfc } from '../../common/utils/area.util';
import { AuditService } from '../audit/audit.service';
import {
  ExcelRowError,
  ExcelValidatedFacilityRow,
} from './dto/import-excel.dto';
import { calculateRiskScoreAndLevel, RiskService } from './risk.service';

export const MAX_EXCEL_FILE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 500;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface TemplateColumnDef {
  key: keyof CanonicalExcelRow;
  header: string;
  width: number;
}

interface CanonicalExcelRow {
  code?: unknown;
  name?: unknown;
  facilityTypeCode?: unknown;
  address?: unknown;
  ward?: unknown;
  district?: unknown;
  province?: unknown;
  areaM2?: unknown;
  floors?: unknown;
  builtYear?: unknown;
  ownerName?: unknown;
  ownerPhone?: unknown;
  ownerEmail?: unknown;
  latitude?: unknown;
  longitude?: unknown;
}

const TEMPLATE_COLUMNS: TemplateColumnDef[] = [
  { key: 'code', header: 'Mã cơ sở (Để trống tự sinh)', width: 24 },
  { key: 'name', header: 'Tên cơ sở *', width: 34 },
  { key: 'facilityTypeCode', header: 'Mã loại hình *', width: 20 },
  { key: 'address', header: 'Địa chỉ *', width: 28 },
  { key: 'ward', header: 'Phường/Xã *', width: 18 },
  { key: 'district', header: 'Quận/Huyện *', width: 18 },
  { key: 'province', header: 'Tỉnh/TP', width: 18 },
  { key: 'areaM2', header: 'Diện tích m2 *', width: 15 },
  { key: 'floors', header: 'Số tầng *', width: 12 },
  { key: 'builtYear', header: 'Năm xây dựng', width: 15 },
  { key: 'ownerName', header: 'Tên chủ cơ sở *', width: 24 },
  { key: 'ownerPhone', header: 'SĐT chủ cơ sở *', width: 18 },
  { key: 'ownerEmail', header: 'Email chủ cơ sở', width: 26 },
  { key: 'latitude', header: 'Vĩ độ (Latitude) *', width: 18 },
  { key: 'longitude', header: 'Kinh độ (Longitude) *', width: 18 },
];

const HEADER_ALIAS_MAP: Record<string, keyof CanonicalExcelRow> = {
  'code': 'code',
  'macoso': 'code',
  'macosodetronqtusinh': 'code',
  'macosodetrongtusinh': 'code',
  'name': 'name',
  'tencoso': 'name',
  'facilitytypecode': 'facilityTypeCode',
  'maloaihinh': 'facilityTypeCode',
  'loaihinh': 'facilityTypeCode',
  'address': 'address',
  'diachi': 'address',
  'ward': 'ward',
  'phuongxa': 'ward',
  'district': 'district',
  'quanhuyen': 'district',
  'province': 'province',
  'tinhtp': 'province',
  'aream2': 'areaM2',
  'dientichm2': 'areaM2',
  'dientich': 'areaM2',
  'floors': 'floors',
  'sotang': 'floors',
  'builtyear': 'builtYear',
  'namxaydung': 'builtYear',
  'ownername': 'ownerName',
  'tenchucoso': 'ownerName',
  'chucoso': 'ownerName',
  'ownerphone': 'ownerPhone',
  'sdtchucoso': 'ownerPhone',
  'sodienthoai': 'ownerPhone',
  'owneremail': 'ownerEmail',
  'emailchucoso': 'ownerEmail',
  'latitude': 'latitude',
  'vido': 'latitude',
  'vidolatitude': 'latitude',
  'longitude': 'longitude',
  'kinhdo': 'longitude',
  'kinhdolongitude': 'longitude',
};

function normalizeHeaderToken(headerText: string): string {
  return headerText
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function extractCellValue(raw: ExcelJS.CellValue): unknown {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw === 'object' && !(raw instanceof Date)) {
    const obj = raw as unknown as Record<string, unknown>;
    if ('result' in obj) {
      return obj.result;
    }
    if ('text' in obj && typeof obj.text === 'string') {
      return obj.text;
    }
    if ('richText' in obj && Array.isArray(obj.richText)) {
      return obj.richText.map((part: { text?: string }) => part.text ?? '').join('');
    }
  }
  return raw;
}

function extractCellString(raw: ExcelJS.CellValue): string {
  const val = extractCellValue(raw);
  if (val === undefined || val === null) return '';
  if (val instanceof Date) return val.toISOString();
  return normalizeNfc(String(val));
}

function parseOptionalNumber(raw: ExcelJS.CellValue): number | undefined {
  const val = extractCellValue(raw);
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : NaN;
  }
  const text = String(val).trim().replace(',', '.');
  if (!text) return undefined;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : NaN;
}

@Injectable()
export class FacilitiesExcelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly riskService: RiskService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Tạo file Excel mẫu (.xlsx) kèm danh mục loại hình cơ sở hợp lệ từ CSDL (FR-13).
   */
  async generateImportTemplate(): Promise<Buffer> {
    const facilityTypes = await this.prisma.facilityType.findMany({
      orderBy: { code: 'asc' },
      select: {
        code: true,
        name: true,
        baseRiskScore: true,
        inspectionIntervalDays: true,
      },
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'G1.8 Fire Safety System';
    workbook.created = new Date();

    const dataSheet = workbook.addWorksheet('Danh_sach_co_so', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    dataSheet.columns = TEMPLATE_COLUMNS.map((col) => ({
      header: col.header,
      key: col.key,
      width: col.width,
    }));

    const headerRow = dataSheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFB91C1C' },
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    headerRow.height = 28;

    const sampleTypeCode = facilityTypes[0]?.code || 'KARAOKE';
    dataSheet.addRow({
      code: '',
      name: 'Cơ sở Mẫu PCCC G18 (Xóa dòng này trước khi nhập)',
      facilityTypeCode: sampleTypeCode,
      address: '88 Nguyễn Du',
      ward: 'Phường Bến Nghé',
      district: 'Quận 1',
      province: 'TP. Hồ Chí Minh',
      areaM2: 650,
      floors: 3,
      builtYear: 2020,
      ownerName: 'Nguyễn Văn A',
      ownerPhone: '0901234567',
      ownerEmail: 'lienhe@example.com',
      latitude: 10.7769,
      longitude: 106.7009,
    });

    const refSheet = workbook.addWorksheet('Danh_muc_loai_hinh', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    refSheet.columns = [
      { header: 'Mã loại hình (facilityTypeCode)', key: 'code', width: 28 },
      { header: 'Tên loại hình cơ sở', key: 'name', width: 48 },
      { header: 'Điểm rủi ro cơ bản', key: 'baseRiskScore', width: 20 },
      { header: 'Chu kỳ kiểm tra (ngày)', key: 'inspectionIntervalDays', width: 22 },
    ];
    const refHeader = refSheet.getRow(1);
    refHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    refHeader.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };

    for (const ft of facilityTypes) {
      refSheet.addRow(ft);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  /**
   * Đọc, kiểm tra hợp lệ từng dòng, xem trước (dryRun=true) hoặc lưu hàng loạt cơ sở PCCC từ Excel (FR-13).
   */
  async importFromExcel(
    currentUser: AuthenticatedUser,
    file: Express.Multer.File | undefined,
    options?: { dryRun?: boolean; ipAddress?: string },
  ) {
    if (currentUser.role !== RoleCode.ADMIN && currentUser.role !== RoleCode.INSPECTOR) {
      throw new ForbiddenException(
        'Chỉ Quản trị viên hoặc Cán bộ kiểm tra mới có quyền nhập cơ sở từ Excel',
      );
    }

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Vui lòng đính kèm file Excel (.xlsx)');
    }

    if (file.size > MAX_EXCEL_FILE_SIZE_BYTES || file.buffer.length > MAX_EXCEL_FILE_SIZE_BYTES) {
      throw new BadRequestException('Dung lượng file Excel tối đa là 5MB');
    }

    const lowerName = (file.originalname || '').toLowerCase();
    const hasZipSignature =
      file.buffer.length >= 2 && file.buffer[0] === 0x50 && file.buffer[1] === 0x4b;
    if (!lowerName.endsWith('.xlsx') || !hasZipSignature) {
      throw new BadRequestException('Chỉ hỗ trợ file Excel định dạng .xlsx hợp lệ');
    }

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(file.buffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    } catch {
      throw new BadRequestException(
        'Không thể đọc nội dung file Excel (.xlsx). Vui lòng dùng đúng file mẫu',
      );
    }

    const worksheet =
      workbook.getWorksheet('Danh_sach_co_so') || workbook.worksheets[0];
    if (!worksheet) {
      throw new BadRequestException('File Excel không chứa trang tính hợp lệ');
    }

    const columnIndexMap = this.resolveColumnMapping(worksheet.getRow(1));
    if (!columnIndexMap.has('name') || !columnIndexMap.has('facilityTypeCode')) {
      throw new BadRequestException(
        'Cấu trúc tiêu đề cột không khớp với file mẫu (thiếu cột Tên cơ sở hoặc Mã loại hình)',
      );
    }

    const parsedRawRows: Array<{
      rowNumber: number;
      cells: Record<keyof CanonicalExcelRow, ExcelJS.CellValue>;
    }> = [];

    for (let r = 2; r <= worksheet.rowCount; r++) {
      const row = worksheet.getRow(r);
      const cells = {} as Record<keyof CanonicalExcelRow, ExcelJS.CellValue>;
      let hasAnyContent = false;

      for (const [key, colIdx] of columnIndexMap.entries()) {
        const cellVal = row.getCell(colIdx).value;
        cells[key] = cellVal;
        if (extractCellString(cellVal) !== '') {
          hasAnyContent = true;
        }
      }

      if (hasAnyContent) {
        parsedRawRows.push({ rowNumber: r, cells });
      }
    }

    if (parsedRawRows.length === 0) {
      throw new BadRequestException('File Excel không có dòng dữ liệu nào để nhập');
    }

    if (parsedRawRows.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(
        `Mỗi lần chỉ được nhập tối đa ${MAX_IMPORT_ROWS} cơ sở (hiện có ${parsedRawRows.length} dòng)`,
      );
    }

    const facilityTypes = await this.prisma.facilityType.findMany();
    const typeByCode = new Map(
      facilityTypes.map((ft) => [ft.code.trim().toUpperCase(), ft]),
    );

    const explicitCodes = Array.from(
      new Set(
        parsedRawRows
          .map((r) => extractCellString(r.cells.code).toUpperCase())
          .filter((c) => c.length > 0),
      ),
    );
    const existingFacilities =
      explicitCodes.length > 0
        ? await this.prisma.facility.findMany({
            where: { code: { in: explicitCodes } },
            select: { code: true },
          })
        : [];
    const existingDbCodes = new Set(existingFacilities.map((f) => f.code.toUpperCase()));
    const seenCodesInFile = new Map<string, number>();

    const errors: ExcelRowError[] = [];
    const validRows: ExcelValidatedFacilityRow[] = [];

    for (const { rowNumber, cells } of parsedRawRows) {
      const rowErrors: ExcelRowError[] = [];
      const addErr = (field: string, message: string) =>
        rowErrors.push({ row: rowNumber, field, message });

      const rawCode = extractCellString(cells.code).toUpperCase();
      const code = rawCode || null;
      if (code) {
        if (seenCodesInFile.has(code)) {
          addErr(
            'code',
            `Mã cơ sở "${code}" bị trùng với dòng ${seenCodesInFile.get(code)} trong cùng file`,
          );
        } else {
          seenCodesInFile.set(code, rowNumber);
        }
        if (existingDbCodes.has(code)) {
          addErr('code', `Mã cơ sở "${code}" đã tồn tại trên hệ thống`);
        }
      }

      const name = extractCellString(cells.name);
      if (!name) addErr('name', 'Tên cơ sở không được để trống');

      const facilityTypeCode = extractCellString(cells.facilityTypeCode).toUpperCase();
      const matchedType = facilityTypeCode ? typeByCode.get(facilityTypeCode) : undefined;
      if (!facilityTypeCode) {
        addErr('facilityTypeCode', 'Mã loại hình cơ sở không được để trống');
      } else if (!matchedType) {
        addErr(
          'facilityTypeCode',
          `Mã loại hình "${facilityTypeCode}" không tồn tại trong danh mục hệ thống`,
        );
      }

      const address = extractCellString(cells.address);
      if (!address) addErr('address', 'Địa chỉ không được để trống');

      const ward = extractCellString(cells.ward);
      if (!ward) addErr('ward', 'Phường/Xã không được để trống');

      const district = extractCellString(cells.district);
      if (!district) {
        addErr('district', 'Quận/Huyện không được để trống');
      } else if (
        currentUser.role === RoleCode.INSPECTOR &&
        !isAreaAllowed(currentUser.areaCode, district)
      ) {
        addErr(
          'district',
          `Địa bàn "${district}" nằm ngoài phạm vi phân công của cán bộ`,
        );
      }

      const province = extractCellString(cells.province) || 'TP. Hồ Chí Minh';

      const areaM2 = parseOptionalNumber(cells.areaM2);
      if (areaM2 === undefined || Number.isNaN(areaM2) || areaM2 <= 0) {
        addErr('areaM2', 'Diện tích sàn (m2) phải là số dương lớn hơn 0');
      }

      const floors = parseOptionalNumber(cells.floors);
      if (
        floors === undefined ||
        Number.isNaN(floors) ||
        !Number.isInteger(floors) ||
        floors < 1
      ) {
        addErr('floors', 'Số tầng phải là số nguyên từ 1 trở lên');
      }

      const builtYear = parseOptionalNumber(cells.builtYear);
      if (
        builtYear !== undefined &&
        (Number.isNaN(builtYear) ||
          !Number.isInteger(builtYear) ||
          builtYear < 1900 ||
          builtYear > 2100)
      ) {
        addErr('builtYear', 'Năm xây dựng phải là số nguyên từ 1900 đến 2100');
      }

      const ownerName = extractCellString(cells.ownerName);
      if (!ownerName) addErr('ownerName', 'Tên chủ cơ sở không được để trống');

      const ownerPhone = extractCellString(cells.ownerPhone);
      if (!ownerPhone) addErr('ownerPhone', 'Số điện thoại chủ cơ sở không được để trống');

      const ownerEmailRaw = extractCellString(cells.ownerEmail).toLowerCase();
      if (ownerEmailRaw && !EMAIL_REGEX.test(ownerEmailRaw)) {
        addErr('ownerEmail', `Email "${ownerEmailRaw}" không đúng định dạng`);
      }

      const latitude = parseOptionalNumber(cells.latitude);
      if (
        latitude === undefined ||
        Number.isNaN(latitude) ||
        latitude < -90 ||
        latitude > 90
      ) {
        addErr('latitude', 'Vĩ độ (latitude) phải là số hợp lệ trong khoảng -90 đến 90');
      }

      const longitude = parseOptionalNumber(cells.longitude);
      if (
        longitude === undefined ||
        Number.isNaN(longitude) ||
        longitude < -180 ||
        longitude > 180
      ) {
        addErr('longitude', 'Kinh độ (longitude) phải là số hợp lệ trong khoảng -180 đến 180');
      }

      if (rowErrors.length > 0) {
        errors.push(...rowErrors);
        continue;
      }

      const requiredRules = Array.isArray(matchedType?.requiredEquipments)
        ? (matchedType.requiredEquipments as Array<{ minQuantity?: number }>)
        : [];
      const requiredEquipCount = requiredRules.reduce(
        (sum, item) => sum + Math.max(1, Number(item?.minQuantity ?? 1) || 1),
        0,
      );
      const predicted = calculateRiskScoreAndLevel({
        baseTypeScore: matchedType!.baseRiskScore,
        areaM2: areaM2!,
        floors: floors!,
        requiredEquipCount,
        missingOrExpiredEquipCount: requiredEquipCount,
        majorViolationCount12m: 0,
        minorViolationCount12m: 0,
        fireIncidentCount12m: 0,
      });

      validRows.push({
        row: rowNumber,
        code,
        name,
        facilityTypeId: matchedType!.id,
        facilityTypeCode: matchedType!.code,
        facilityTypeName: matchedType!.name,
        address,
        ward,
        district,
        province,
        areaM2: areaM2!,
        floors: floors!,
        builtYear: builtYear ?? null,
        ownerName,
        ownerPhone,
        ownerEmail: ownerEmailRaw || null,
        latitude: latitude!,
        longitude: longitude!,
        predictedRiskScore: predicted.score,
        predictedRiskLevel: predicted.riskLevel,
      });
    }

    const totalRows = parsedRawRows.length;
    const validCount = validRows.length;
    const invalidCount = totalRows - validCount;
    const isDryRun = Boolean(options?.dryRun);

    if (isDryRun) {
      return {
        dryRun: true,
        imported: false,
        totalRows,
        validCount,
        invalidCount,
        validRows,
        errors,
      };
    }

    if (errors.length > 0) {
      throw new BadRequestException({
        message: `Phát hiện ${errors.length} lỗi dữ liệu trong file Excel (${invalidCount}/${totalRows} dòng không hợp lệ)`,
        error: {
          totalRows,
          validCount,
          invalidCount,
          errors,
        },
      });
    }

    const createdFacilities = await this.prisma.$transaction(async (tx) => {
      let nextSeq = (await tx.facility.count()) + 1;
      const reservedCodes = new Set(
        validRows.map((r) => r.code).filter((c): c is string => Boolean(c)),
      );
      const savedList = [];

      for (const item of validRows) {
        let finalCode = item.code;
        if (!finalCode) {
          for (let attempt = 0; attempt < 50; attempt++) {
            const candidate = `CS-HCM-${String(nextSeq).padStart(4, '0')}`;
            nextSeq += 1;
            if (!reservedCodes.has(candidate)) {
              const dup = await tx.facility.findUnique({ where: { code: candidate } });
              if (!dup) {
                finalCode = candidate;
                reservedCodes.add(candidate);
                break;
              }
            }
          }
          if (!finalCode) {
            finalCode = `CS-HCM-${Date.now().toString().slice(-6)}-${item.row}`;
            reservedCodes.add(finalCode);
          }
        }

        const created = await tx.facility.create({
          data: {
            code: finalCode,
            name: item.name,
            facilityTypeId: item.facilityTypeId,
            address: item.address,
            ward: item.ward,
            district: item.district,
            province: item.province,
            areaM2: item.areaM2,
            floors: item.floors,
            builtYear: item.builtYear,
            ownerName: item.ownerName,
            ownerPhone: item.ownerPhone,
            ownerEmail: item.ownerEmail,
            assignedInspectorId:
              currentUser.role === RoleCode.INSPECTOR ? currentUser.id : undefined,
            latitude: item.latitude,
            longitude: item.longitude,
          },
        });

        const risk = await this.riskService.recalculateFacilityRisk(created.id, {
          performedByUserId: currentUser.id,
          reason: 'Nhập hàng loạt cơ sở từ file Excel (FR-13)',
          triggerEvent: 'FACILITY_CREATED',
          tx,
        });

        savedList.push({
          ...created,
          riskScore: risk.appliedScore,
          riskLevel: risk.appliedRiskLevel,
          riskBreakdown: risk.breakdown,
        });
      }

      return savedList;
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'IMPORT_FACILITIES_EXCEL',
      entity: 'FACILITY',
      entityId: currentUser.id,
      afterData: {
        fileName: file.originalname,
        importedCount: createdFacilities.length,
        facilityCodes: createdFacilities.map((f) => f.code),
      },
      ipAddress: options?.ipAddress,
    });

    return {
      dryRun: false,
      imported: true,
      totalRows,
      importedCount: createdFacilities.length,
      errors: [],
      facilities: createdFacilities,
    };
  }

  private resolveColumnMapping(headerRow: ExcelJS.Row): Map<keyof CanonicalExcelRow, number> {
    const map = new Map<keyof CanonicalExcelRow, number>();
    headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const rawText = extractCellString(cell.value);
      const token = normalizeHeaderToken(rawText);
      const canonical = HEADER_ALIAS_MAP[token];
      if (canonical && !map.has(canonical)) {
        map.set(canonical, colNumber);
      }
    });
    return map;
  }
}
