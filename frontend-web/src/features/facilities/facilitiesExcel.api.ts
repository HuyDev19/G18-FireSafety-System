import axios from 'axios';
import { apiClient } from '../../services/apiClient';
import type { RiskLevelCode } from '../../types/pccc.types';
import type {
  ExcelRowError,
  ExcelValidatedFacilityRow,
  FacilityImportCommitResult,
  FacilityImportPreview,
  FacilityImportRecordSummary,
  FacilityImportValidationSummary,
} from './facilitiesExcel.types';

export const FACILITY_IMPORT_MAX_FILE_SIZE = 5 * 1024 * 1024;
export const FACILITY_IMPORT_MAX_ROWS = 500;
export const FACILITY_IMPORT_TEMPLATE_FILENAME = 'mau-nhap-co-so-pccc.xlsx';
const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type FacilityImportErrorCode =
  | 'INVALID_FILE' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'TOO_LARGE' | 'RATE_LIMITED'
  | 'SERVER_ERROR' | 'NETWORK_ERROR' | 'TIMEOUT' | 'CANCELED'
  | 'MALFORMED_RESPONSE' | 'API_ERROR' | 'UNKNOWN';

export class FacilityImportApiError extends Error {
  constructor(
    readonly code: FacilityImportErrorCode,
    message: string,
    readonly status?: number,
    readonly rowErrors: ExcelRowError[] = [],
    readonly validation?: FacilityImportValidationSummary,
  ) {
    super(message);
    this.name = 'FacilityImportApiError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function malformed(): never {
  throw new FacilityImportApiError('MALFORMED_RESPONSE', 'Máy chủ trả về dữ liệu nhập Excel không đúng định dạng.');
}

function text(value: unknown, required = false): string {
  if (typeof value !== 'string' || (required && value.trim().length === 0)) return malformed();
  return value;
}

function number(value: unknown, min = -Infinity, max = Infinity, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max
    || (integer && !Number.isSafeInteger(value))) return malformed();
  return value;
}

function riskLevel(value: unknown): RiskLevelCode {
  if (value === 'LOW' || value === 'MEDIUM' || value === 'HIGH') return value;
  return malformed();
}

function nullableText(value: unknown): string | null {
  return value === null ? null : text(value);
}

function parseRowError(value: unknown): ExcelRowError {
  if (!isRecord(value)) return malformed();
  return {
    row: number(value.row, 2, Infinity, true),
    field: text(value.field, true),
    message: text(value.message, true),
  };
}

function parseValidatedRow(value: unknown): ExcelValidatedFacilityRow {
  if (!isRecord(value)) return malformed();
  return {
    row: number(value.row, 2, Infinity, true),
    code: nullableText(value.code),
    name: text(value.name, true),
    facilityTypeId: text(value.facilityTypeId, true),
    facilityTypeCode: text(value.facilityTypeCode, true),
    facilityTypeName: text(value.facilityTypeName, true),
    address: text(value.address, true),
    ward: text(value.ward, true),
    district: text(value.district, true),
    province: text(value.province, true),
    areaM2: number(value.areaM2, 0),
    floors: number(value.floors, 1, Infinity, true),
    builtYear: value.builtYear === null ? null : number(value.builtYear, 1900, 2100, true),
    ownerName: text(value.ownerName, true),
    ownerPhone: text(value.ownerPhone, true),
    ownerEmail: nullableText(value.ownerEmail),
    latitude: number(value.latitude, -90, 90),
    longitude: number(value.longitude, -180, 180),
    predictedRiskScore: number(value.predictedRiskScore, 0, 100, true),
    predictedRiskLevel: riskLevel(value.predictedRiskLevel),
  };
}

function parseEnvelope(value: unknown): unknown {
  if (!isRecord(value) || value.success !== true || typeof value.message !== 'string'
    || !Object.prototype.hasOwnProperty.call(value, 'data')) {
    if (isRecord(value) && typeof value.message === 'string') {
      throw new FacilityImportApiError('API_ERROR', value.message);
    }
    return malformed();
  }
  return value.data;
}

function parsePreview(value: unknown): FacilityImportPreview {
  if (!isRecord(value) || value.dryRun !== true || value.imported !== false
    || !Array.isArray(value.validRows) || !Array.isArray(value.errors)) return malformed();
  const totalRows = number(value.totalRows, 1, FACILITY_IMPORT_MAX_ROWS, true);
  const validCount = number(value.validCount, 0, totalRows, true);
  const invalidCount = number(value.invalidCount, 0, totalRows, true);
  const validRows = value.validRows.map(parseValidatedRow);
  const errors = value.errors.map(parseRowError);
  if (validCount + invalidCount !== totalRows || validRows.length !== validCount) return malformed();
  return { dryRun: true, imported: false, totalRows, validCount, invalidCount, validRows, errors };
}

function parseImportedFacility(value: unknown): FacilityImportRecordSummary {
  if (!isRecord(value)) return malformed();
  return {
    id: text(value.id, true),
    code: text(value.code, true),
    name: text(value.name, true),
    riskScore: number(value.riskScore, 0, 100, true),
    riskLevel: riskLevel(value.riskLevel),
  };
}

function parseCommitResult(value: unknown): FacilityImportCommitResult {
  if (!isRecord(value) || value.dryRun !== false || value.imported !== true
    || !Array.isArray(value.errors) || value.errors.length !== 0 || !Array.isArray(value.facilities)) {
    return malformed();
  }
  const totalRows = number(value.totalRows, 1, FACILITY_IMPORT_MAX_ROWS, true);
  const importedCount = number(value.importedCount, 1, totalRows, true);
  const facilities = value.facilities.map(parseImportedFacility);
  if (importedCount !== totalRows || facilities.length !== importedCount) return malformed();
  return { dryRun: false, imported: true, totalRows, importedCount, errors: [], facilities };
}

export function validateFacilityImportFile(file: File | null): string | null {
  if (!file) return 'Chọn file Excel theo mẫu trước khi tiếp tục.';
  if (!file.name.toLowerCase().endsWith('.xlsx')) return 'Chỉ hỗ trợ file có định dạng .xlsx.';
  if (file.size === 0) return 'File Excel đang trống.';
  if (file.size > FACILITY_IMPORT_MAX_FILE_SIZE) return 'Dung lượng file Excel tối đa là 5 MB.';
  return null;
}

async function errorPayload(value: unknown): Promise<unknown> {
  if (value instanceof Blob) {
    const body = await value.text();
    if (!body) return null;
    try {
      const parsed: unknown = JSON.parse(body);
      return parsed;
    } catch {
      return body;
    }
  }
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed;
    } catch {
      return value;
    }
  }
  return value;
}

function parseRowErrors(value: unknown): ExcelRowError[] {
  if (!Array.isArray(value)) return [];
  const result: ExcelRowError[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.field !== 'string' || typeof item.message !== 'string') continue;
    const row = item.row;
    if (typeof row !== 'number' || !Number.isSafeInteger(row) || row < 2) continue;
    result.push({ row, field: item.field, message: item.message });
  }
  return result;
}

function parseValidationSummary(value: unknown): FacilityImportValidationSummary | undefined {
  if (!isRecord(value)) return undefined;
  const { totalRows, validCount, invalidCount } = value;
  if (typeof totalRows !== 'number' || typeof validCount !== 'number' || typeof invalidCount !== 'number'
    || !Number.isSafeInteger(totalRows) || !Number.isSafeInteger(validCount) || !Number.isSafeInteger(invalidCount)) return undefined;
  if (totalRows < 0 || validCount < 0 || invalidCount < 0 || validCount + invalidCount !== totalRows) return undefined;
  return { totalRows, validCount, invalidCount };
}

async function normalizeError(error: unknown): Promise<FacilityImportApiError> {
  if (error instanceof FacilityImportApiError) return error;
  if (axios.isCancel(error) || (axios.isAxiosError(error) && error.code === 'ERR_CANCELED')) {
    return new FacilityImportApiError('CANCELED', 'Yêu cầu đã được hủy.');
  }
  if (!axios.isAxiosError(error)) return new FacilityImportApiError('UNKNOWN', 'Không thể hoàn tất yêu cầu nhập Excel.');
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return new FacilityImportApiError('TIMEOUT', 'Yêu cầu đã hết thời gian chờ.');
  }
  if (error.response) {
    const status = error.response.status;
    const payload = await errorPayload(error.response.data);
    const body = isRecord(payload) ? payload : null;
    const details = body && isRecord(body.error) ? body.error : null;
    const message = body && typeof body.message === 'string' ? body.message : '';
    const code: FacilityImportErrorCode = status === 401 ? 'UNAUTHORIZED'
      : status === 403 ? 'FORBIDDEN'
        : status === 413 ? 'TOO_LARGE'
          : status === 429 ? 'RATE_LIMITED'
            : status >= 500 ? 'SERVER_ERROR'
              : status === 400 ? 'API_ERROR' : 'UNKNOWN';
    const fallback = code === 'UNAUTHORIZED' ? 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'
      : code === 'FORBIDDEN' ? 'Bạn không có quyền nhập cơ sở từ Excel.'
        : code === 'TOO_LARGE' ? 'Dung lượng file Excel tối đa là 5 MB.'
          : code === 'RATE_LIMITED' ? 'Có quá nhiều yêu cầu. Vui lòng chờ rồi thử lại.'
            : code === 'SERVER_ERROR' ? 'Máy chủ gặp lỗi khi xử lý. Nếu đang xác nhận nhập, hãy kiểm tra danh sách trước khi thao tác lại.'
              : 'Máy chủ chưa thể xử lý yêu cầu nhập Excel.';
    return new FacilityImportApiError(
      code,
      code === 'API_ERROR' && message ? message : fallback,
      status,
      parseRowErrors(details?.errors),
      parseValidationSummary(details ?? undefined),
    );
  }
  if (error.code === 'ERR_NETWORK' || error.request) {
    return new FacilityImportApiError('NETWORK_ERROR', 'Không thể kết nối máy chủ. Hãy kiểm tra kết nối.');
  }
  return new FacilityImportApiError('UNKNOWN', 'Không thể hoàn tất yêu cầu nhập Excel.');
}

function uploadData(file: File): FormData {
  const formData = new FormData();
  formData.append('file', file, file.name);
  return formData;
}

export async function downloadFacilityImportTemplate(signal?: AbortSignal): Promise<Blob> {
  try {
    if (signal?.aborted) throw new FacilityImportApiError('CANCELED', 'Yêu cầu đã được hủy.');
    const blob = await apiClient.get<Blob, Blob>('/facilities/import-template', {
      responseType: 'blob',
      signal,
      headers: { Accept: XLSX_MIME_TYPE },
    });
    if (signal?.aborted) throw new FacilityImportApiError('CANCELED', 'Yêu cầu đã được hủy.');
    if (!(blob instanceof Blob)) return malformed();
    if (blob.type.split(';', 1)[0].trim().toLowerCase() !== XLSX_MIME_TYPE) {
      const payload = await errorPayload(blob);
      const message = isRecord(payload) && typeof payload.message === 'string'
        ? payload.message : 'Máy chủ không trả về file Excel mẫu hợp lệ.';
      throw new FacilityImportApiError('MALFORMED_RESPONSE', message);
    }
    return blob;
  } catch (error) {
    throw await normalizeError(error);
  }
}

async function upload(file: File, dryRun: boolean, signal?: AbortSignal): Promise<unknown> {
  const validationError = validateFacilityImportFile(file);
  if (validationError) throw new FacilityImportApiError('INVALID_FILE', validationError);
  if (signal?.aborted) throw new FacilityImportApiError('CANCELED', 'Yêu cầu đã được hủy.');
  const response: unknown = await apiClient.post<unknown, unknown>(
    '/facilities/import-excel',
    uploadData(file),
    {
      params: { dryRun },
      signal,
      headers: { 'Content-Type': 'multipart/form-data' },
    },
  );
  if (signal?.aborted) throw new FacilityImportApiError('CANCELED', 'Yêu cầu đã được hủy.');
  return parseEnvelope(response);
}

export async function previewFacilityImport(file: File, signal?: AbortSignal): Promise<FacilityImportPreview> {
  try {
    return parsePreview(await upload(file, true, signal));
  } catch (error) {
    throw await normalizeError(error);
  }
}

export async function commitFacilityImport(file: File, signal?: AbortSignal): Promise<FacilityImportCommitResult> {
  try {
    return parseCommitResult(await upload(file, false, signal));
  } catch (error) {
    throw await normalizeError(error);
  }
}
