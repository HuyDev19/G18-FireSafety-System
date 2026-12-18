import axios from 'axios';
import type { RiskLevelCode } from '../../types/pccc.types';
import { normalizePdfHash } from '../inspections/pc03/verification';
import {
  DEMO_PUBLIC_FACILITIES,
  type PublicComplianceStatus,
  type PublicFacilitySearchParams,
  type PublicFacilitySearchResult,
  type PublicFacilityStatus,
  type PublicFacilitySummary,
  type PublicPc03VerifyResult,
} from './publicLookup.types';

/**
 * Client công khai riêng biệt: không gửi Bearer token, không tự động chuyển hướng sang /login.
 */
const publicHttp = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 12000,
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMissingPublicEndpoint(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  if (!error.response) return false;
  if (error.response.status !== 404) return false;
  const msg = String((error.response.data as { message?: unknown } | undefined)?.message ?? '');
  return /^Cannot GET \/api\/public/i.test(msg) || msg === '' || /Not Found/i.test(msg);
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

function parseRiskLevel(value: unknown): RiskLevelCode {
  if (value === 'HIGH' || value === 'MEDIUM' || value === 'LOW') return value;
  return 'LOW';
}

function parseStatus(value: unknown): PublicFacilityStatus {
  if (value === 'ACTIVE' || value === 'SUSPENDED' || value === 'CLOSED') return value;
  return 'ACTIVE';
}

function parseComplianceStatus(value: unknown): PublicComplianceStatus | undefined {
  if (value === 'COMPLIANT' || value === 'NEEDS_REMEDIATION' || value === 'UNINSPECTED') {
    return value;
  }
  return undefined;
}

function parsePublicFacility(raw: unknown): PublicFacilitySummary | null {
  if (!isRecord(raw)) return null;
  const code = typeof raw.code === 'string' ? raw.code.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!code || !name) return null;

  const facilityTypeObj = isRecord(raw.facilityType) ? raw.facilityType : null;
  const facilityTypeName =
    (typeof raw.facilityTypeName === 'string' && raw.facilityTypeName.trim()) ||
    (facilityTypeObj && typeof facilityTypeObj.name === 'string' && facilityTypeObj.name.trim()) ||
    'Cơ sở thuộc diện quản lý PCCC';
  const complianceStatus = parseComplianceStatus(raw.complianceStatus);

  return {
    ...(typeof raw.id === 'string' && raw.id.trim() ? { id: raw.id.trim() } : {}),
    code,
    name,
    facilityTypeName,
    address: typeof raw.address === 'string' ? raw.address : '',
    ward: typeof raw.ward === 'string' ? raw.ward : '',
    district: typeof raw.district === 'string' ? raw.district : '',
    province: typeof raw.province === 'string' ? raw.province : 'TP. Hồ Chí Minh',
    riskLevel: parseRiskLevel(raw.riskLevel),
    status: parseStatus(raw.status),
    ...(complianceStatus ? { complianceStatus } : {}),
    lastInspectedAt: typeof raw.lastInspectedAt === 'string' ? raw.lastInspectedAt : null,
    latitude: typeof raw.latitude === 'number' && Number.isFinite(raw.latitude) ? raw.latitude : null,
    longitude:
      typeof raw.longitude === 'number' && Number.isFinite(raw.longitude) ? raw.longitude : null,
    ...(typeof raw.openViolationCount === 'number'
      ? { openViolationCount: raw.openViolationCount }
      : {}),
    ...(typeof raw.approvedInspectionCount === 'number'
      ? { approvedInspectionCount: raw.approvedInspectionCount }
      : {}),
  };
}

function filterDemoFacilities(params: PublicFacilitySearchParams): PublicFacilitySearchResult {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.max(1, Math.min(50, params.limit ?? 10));
  const needle = normalizeText(params.search ?? '');
  const district = params.district?.trim() ?? '';
  const riskLevel = params.riskLevel ?? '';

  const filtered = DEMO_PUBLIC_FACILITIES.filter((item) => {
    if (district && item.district !== district) return false;
    if (riskLevel && item.riskLevel !== riskLevel) return false;
    if (needle) {
      const hay = normalizeText(`${item.code} ${item.name} ${item.address} ${item.ward} ${item.district}`);
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return {
    items: filtered.slice(start, start + limit),
    total,
    page: safePage,
    limit,
    totalPages,
    source: 'demo',
  };
}

export async function searchPublicFacilities(
  params: PublicFacilitySearchParams,
  signal?: AbortSignal,
): Promise<PublicFacilitySearchResult> {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.max(1, Math.min(50, params.limit ?? 10));
  const query: Record<string, string | number> = { page, limit };
  if (params.search?.trim()) query.search = params.search.trim();
  if (params.district?.trim()) query.district = params.district.trim();
  if (params.riskLevel) query.riskLevel = params.riskLevel;

  try {
    const res = await publicHttp.get<unknown>('/public/facilities', { params: query, signal });
    const body = res.data;
    const envelope = isRecord(body) ? body : {};
    const rawList = Array.isArray(envelope.data) ? envelope.data : [];
    const items = rawList
      .map(parsePublicFacility)
      .filter((item): item is PublicFacilitySummary => item !== null);
    const meta = isRecord(envelope.meta) ? envelope.meta : {};
    const total = typeof meta.total === 'number' ? meta.total : items.length;
    const totalPages =
      typeof meta.totalPages === 'number'
        ? Math.max(1, meta.totalPages)
        : Math.max(1, Math.ceil(total / limit));

    return { items, total, page, limit, totalPages, source: 'live' };
  } catch (error) {
    if (axios.isCancel(error)) throw error;
    if (isMissingPublicEndpoint(error)) {
      return filterDemoFacilities(params);
    }
    if (axios.isAxiosError(error) && error.response?.status === 429) {
      throw new Error('Bạn đang thao tác quá nhanh. Vui lòng đợi vài giây rồi thử lại.');
    }
    throw new Error('Không thể tải danh sách cơ sở công khai. Vui lòng kiểm tra kết nối và thử lại.');
  }
}

export async function getPublicFacilityDetail(
  idOrCode: string,
  signal?: AbortSignal,
): Promise<{ facility: PublicFacilitySummary | null; source: 'live' | 'demo' }> {
  try {
    const res = await publicHttp.get<unknown>(`/public/facilities/${encodeURIComponent(idOrCode)}`, {
      signal,
    });
    const body = res.data;
    const raw = isRecord(body) && 'data' in body ? body.data : body;
    return { facility: parsePublicFacility(raw), source: 'live' };
  } catch (error) {
    if (axios.isCancel(error)) throw error;
    if (isMissingPublicEndpoint(error)) {
      const found =
        DEMO_PUBLIC_FACILITIES.find((item) => item.id === idOrCode || item.code === idOrCode) ??
        null;
      return { facility: found, source: 'demo' };
    }
    return { facility: null, source: 'live' };
  }
}

export async function verifyPublicPc03(
  rawHash: string | null | undefined,
  signal?: AbortSignal,
): Promise<PublicPc03VerifyResult> {
  const pdfHash = normalizePdfHash(rawHash);
  if (!pdfHash) {
    return {
      state: 'malformed',
      message: 'Mã xác thực SHA-256 không đúng định dạng (cần đúng 64 ký tự chữ số 0–9 và chữ a–f).',
    };
  }

  try {
    const res = await publicHttp.get<unknown>('/public/inspections/verify', {
      params: { pdfHash },
      signal,
    });
    const body = res.data;
    const data = isRecord(body) && isRecord(body.data) ? body.data : isRecord(body) ? body : {};

    if (data.valid === true) {
      const inspection = isRecord(data.inspection) ? data.inspection : data;
      const facility = isRecord(inspection.facility)
        ? inspection.facility
        : isRecord(data.facility)
          ? data.facility
          : {};
      const summaryRaw = isRecord(inspection.criteriaSummary) ? inspection.criteriaSummary : null;
      const criteriaSummary =
        summaryRaw &&
        typeof summaryRaw.total === 'number' &&
        typeof summaryRaw.passCount === 'number' &&
        typeof summaryRaw.failCount === 'number' &&
        typeof summaryRaw.naCount === 'number'
          ? {
              total: summaryRaw.total,
              passCount: summaryRaw.passCount,
              failCount: summaryRaw.failCount,
              naCount: summaryRaw.naCount,
            }
          : undefined;

      return {
        state: 'valid',
        pdfHash,
        facilityCode:
          (typeof facility.code === 'string' && facility.code) ||
          (typeof data.facilityCode === 'string' && data.facilityCode) ||
          '—',
        facilityName:
          (typeof facility.name === 'string' && facility.name) ||
          (typeof data.facilityName === 'string' && data.facilityName) ||
          'Cơ sở thuộc diện quản lý PCCC',
        district:
          (typeof facility.district === 'string' && facility.district) ||
          (typeof data.district === 'string' && data.district) ||
          '',
        result:
          (typeof inspection.result === 'string' && inspection.result) ||
          (typeof data.result === 'string' && data.result) ||
          'PASSED',
        approvedAt:
          (typeof inspection.approvedAt === 'string' && inspection.approvedAt) ||
          (typeof data.approvedAt === 'string' && data.approvedAt) ||
          null,
        inspectingAgencyName:
          (typeof inspection.inspectingAgencyName === 'string' &&
            inspection.inspectingAgencyName) ||
          (typeof data.inspectingAgencyName === 'string' && data.inspectingAgencyName) ||
          null,
        score: typeof inspection.score === 'number' ? inspection.score : null,
        ...(criteriaSummary ? { criteriaSummary } : {}),
      };
    }

    const verificationStatus =
      data.verificationStatus === 'TAMPERED' ||
      data.verificationStatus === 'NOT_FOUND' ||
      data.verificationStatus === 'INVALID_FORMAT'
        ? data.verificationStatus
        : undefined;

    return {
      state: 'invalid',
      pdfHash,
      ...(verificationStatus ? { verificationStatus } : {}),
      message:
        typeof data.message === 'string' && data.message.trim()
          ? data.message
          : 'Không tìm thấy biên bản PC03 hợp lệ khớp với mã này. Biên bản có thể chưa được duyệt hoặc đã bị chỉnh sửa.',
    };
  } catch (error) {
    if (axios.isCancel(error)) throw error;
    if (isMissingPublicEndpoint(error)) {
      return {
        state: 'pending_api',
        pdfHash,
        message:
          'Mã SHA-256 đúng định dạng 64 ký tự. Cổng đối chiếu trực tuyến trên máy chủ đang được kết nối — vui lòng đối chiếu lại sau khi API công khai hoàn tất.',
      };
    }
    if (axios.isAxiosError(error) && error.response?.status === 429) {
      throw new Error('Bạn đang tra cứu quá nhanh. Vui lòng chờ một lát rồi thử lại.');
    }
    throw new Error('Không thể kết nối máy chủ để xác thực biên bản. Vui lòng thử lại sau.');
  }
}
