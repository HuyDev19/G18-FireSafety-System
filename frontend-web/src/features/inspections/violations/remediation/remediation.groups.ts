import type { Violation } from '../violations.types';

export type CriteriaGroupCode =
  | 'EGRESS' | 'ALARM' | 'EXTINGUISHER' | 'WATER_SUPPLY' | 'ELECTRICAL' | 'DOCUMENTS';
export type RemediationGroupCode = CriteriaGroupCode | 'GENERAL';

/** Tên nhóm phải trùng InspectionCriteria.groupName trong backend-api/prisma/seed.ts. */
export const groupLabels: Record<RemediationGroupCode, string> = {
  EGRESS: 'Lối & Đường thoát nạn',
  ALARM: 'Hệ thống Báo cháy tự động',
  EXTINGUISHER: 'Phương tiện Chữa cháy ban đầu',
  WATER_SUPPLY: 'Hệ thống Cấp nước Chữa cháy',
  ELECTRICAL: 'An toàn Hệ thống Điện',
  DOCUMENTS: 'Hồ sơ Quản lý & Phương án PCCC',
  GENERAL: 'Nội dung khác',
};
export const groupCodes = Object.keys(groupLabels) as RemediationGroupCode[];
const criteriaGroups = groupCodes.filter((code): code is CriteriaGroupCode => code !== 'GENERAL');

/** strong: tên hệ thống/thiết bị. weak: từ hay dùng để chỉ vị trí hoặc giấy tờ chung, chỉ xét khi không có từ strong nào. */
const keywords: Record<CriteriaGroupCode, { strong: string[]; weak: string[] }> = {
  EGRESS: {
    strong: ['thoát nạn', 'lối thoát', 'cửa thoát', 'đèn exit', 'đèn sự cố', 'chiếu sáng sự cố', 'panic bar'],
    weak: ['lối đi', 'hành lang', 'cầu thang'],
  },
  ALARM: {
    strong: ['báo cháy', 'đầu báo', 'tủ trung tâm', 'nút ấn', 'chuông báo', 'còi báo', 'báo khói', 'báo nhiệt'],
    weak: [],
  },
  EXTINGUISHER: {
    strong: ['bình chữa cháy', 'bình cứu hỏa', 'bình bột', 'bình khí', 'bình co2', 'mfz', 'mfz4', 'mfz8', 'mfz35', 'mt3', 'mt5'],
    weak: ['nạp sạc', 'kim đồng hồ'],
  },
  WATER_SUPPLY: {
    strong: ['máy bơm', 'bơm chữa cháy', 'họng nước', 'cuộn vòi', 'vòi chữa cháy', 'lăng phun', 'sprinkler', 'bể nước'],
    weak: ['áp lực nước'],
  },
  ELECTRICAL: {
    strong: ['dây dẫn', 'dây điện', 'tủ điện', 'aptomat', 'ổ cắm', 'chống giật', 'quá tải', 'nguy hiểm điện'],
    weak: [],
  },
  DOCUMENTS: {
    strong: ['thẩm duyệt', 'nghiệm thu pccc', 'phương án chữa cháy', 'phương án pccc', 'huấn luyện'],
    weak: ['giấy chứng nhận', 'hồ sơ', 'văn bản'],
  },
};

const words = (text: string) =>
  ` ${text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
const stripMarks = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

function matches(text: string, tier: 'strong' | 'weak'): CriteriaGroupCode[] {
  const source = words(text);
  // Giữ dấu khi so khớp ("vòi" khác "với", "bình khí" khác "bình khi"); chỉ bỏ dấu khi cả câu gõ không dấu.
  const unmarked = stripMarks(source) === source;
  return criteriaGroups.filter(code =>
    keywords[code][tier].some(keyword => source.includes(words(unmarked ? stripMarks(keyword) : keyword))));
}

export type GroupSource = 'CRITERIA' | 'KEYWORD' | 'NONE';
export interface ResolvedGroup { code: RemediationGroupCode; source: GroupSource }
export type GroupableViolation = Pick<Violation, 'description' | 'criteria'>;

export function groupFromLabel(label: string): RemediationGroupCode | null {
  return groupCodes.find(code => words(groupLabels[code]) === words(label)) ?? null;
}

/**
 * Nhận diện nhóm tiêu chí PC03 của vi phạm.
 * (a) CRITERIA: backend trả criteria.groupName (Tuần 10) thì dùng thẳng.
 * (b) KEYWORD: đoán theo mô tả. Backend sinh mô tả dạng "<nội dung tiêu chí> – <ghi chú cán bộ>",
 *     nên xét phần tiêu chí trước để ghi chú không làm lệch nhóm.
 * (c) NONE: không khớp hoặc khớp nhiều nhóm, trả GENERAL để chủ cơ sở tự chọn.
 *
 * Ví dụ: "02 bình chữa cháy bột MFZ4 hết áp lực" => EXTINGUISHER
 *        "Lối đi... thoát nạn thông thoáng... – Bình chữa cháy chắn lối" => EGRESS
 *        "Phối hợp với đơn vị quản lý tòa nhà" => GENERAL
 */
export function resolveViolationGroup(violation: GroupableViolation): ResolvedGroup {
  const official = violation.criteria?.groupName && groupFromLabel(violation.criteria.groupName);
  if (official) return { code: official, source: 'CRITERIA' };

  const criterion = violation.description.split(' – ')[0];
  for (const text of [criterion, violation.description]) {
    for (const tier of ['strong', 'weak'] as const) {
      const found = matches(text, tier);
      if (found.length === 1) return { code: found[0], source: 'KEYWORD' };
      if (found.length > 1) return { code: 'GENERAL', source: 'NONE' };
    }
  }
  return { code: 'GENERAL', source: 'NONE' };
}

/** Nhóm chính thức từ backend luôn thắng; nếu chỉ là đoán thì ưu tiên lựa chọn tay của chủ cơ sở. */
export function effectiveGroup(
  chosen: RemediationGroupCode | null,
  violation: GroupableViolation,
): RemediationGroupCode {
  const resolved = resolveViolationGroup(violation);
  return resolved.source === 'CRITERIA' ? resolved.code : chosen ?? resolved.code;
}
