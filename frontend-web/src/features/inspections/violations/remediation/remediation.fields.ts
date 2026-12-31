import type { CriteriaGroupCode, RemediationGroupCode } from './remediation.groups';

interface BaseField {
  /** Khóa trong remediationData.details, trùng tên cột Equipment/Document khi cùng ý nghĩa. */
  key: string;
  label: string;
  required: boolean;
  hint?: string;
  fullWidth?: boolean;
  /** Cán bộ cần đối chiếu với tem hoặc giấy tờ trong ảnh. */
  highlight?: boolean;
}
export type ExtraField =
  | (BaseField & { type: 'text'; maxLength: number; placeholder?: string })
  | (BaseField & { type: 'number'; min: number; max: number; integer: boolean; unit?: string })
  /** PAST: không sau hôm nay. FUTURE: không trước hôm nay. after: phải sau ngày ở trường được nêu. */
  | (BaseField & { type: 'date'; rule: 'PAST' | 'FUTURE'; after?: string })
  | (BaseField & {
      type: 'select';
      options: readonly { value: string; label: string }[];
      /** Giá trị duy nhất được phép nộp, kèm thông báo khi chọn giá trị khác. */
      mustBe?: { value: string; message: string };
    });

export interface ExtraRemediationBlock {
  title: string;
  fields: readonly ExtraField[];
}

const quantity = (label: string): ExtraField =>
  ({ key: 'quantity', label, type: 'number', required: true, min: 1, max: 9999, integer: true });
const location: ExtraField = {
  key: 'locationNote', label: 'Vị trí', type: 'text', required: true, maxLength: 80,
  placeholder: 'Ví dụ: Tầng 2, hành lang phía Đông',
};
const testedOn: ExtraField =
  { key: 'testedOn', label: 'Ngày thử nghiệm', type: 'date', required: true, rule: 'PAST' };

export const extraBlocks: Record<CriteriaGroupCode, ExtraRemediationBlock> = {
  EGRESS: {
    title: 'Thông tin lối, đường thoát nạn',
    fields: [
      { key: 'component', label: 'Hạng mục xử lý', type: 'select', required: true, options: [
        { value: 'PASSAGE', label: 'Dọn lối đi, hành lang, cầu thang' },
        { value: 'EXIT_DOOR', label: 'Sửa cửa thoát nạn' },
        { value: 'EXIT_LIGHT', label: 'Đèn Exit, đèn chiếu sáng sự cố' },
      ] },
      quantity('Số hạng mục đã xử lý'),
      { ...location, fullWidth: true },
    ],
  },
  ALARM: {
    title: 'Thông tin hệ thống báo cháy',
    fields: [
      { key: 'component', label: 'Hạng mục xử lý', type: 'select', required: true, options: [
        { value: 'CONTROL_PANEL', label: 'Tủ trung tâm báo cháy' },
        { value: 'DETECTOR', label: 'Đầu báo khói, nhiệt' },
        { value: 'CALL_POINT', label: 'Nút ấn báo cháy' },
        { value: 'ALARM_BELL', label: 'Chuông, còi báo động' },
      ] },
      quantity('Số thiết bị đã xử lý'),
      { key: 'testResult', label: 'Kết quả thử nghiệm sau sửa', type: 'select', required: true,
        options: [{ value: 'PASS', label: 'Đạt' }, { value: 'FAIL', label: 'Không đạt' }],
        mustBe: { value: 'PASS', message: 'Thử nghiệm chưa đạt thì chưa thể báo cáo. Hãy khắc phục và thử lại.' } },
      testedOn,
    ],
  },
  EXTINGUISHER: {
    title: 'Thông tin bình chữa cháy',
    fields: [
      { key: 'action', label: 'Hạng mục xử lý', type: 'select', required: true, options: [
        { value: 'RECHARGE', label: 'Nạp sạc lại bình' },
        { value: 'REPLACE', label: 'Thay bình mới' },
        { value: 'ADD', label: 'Bổ sung thêm bình' },
      ] },
      quantity('Số bình đã xử lý'),
      { key: 'brandModel', label: 'Loại bình', type: 'text', required: false, maxLength: 40, placeholder: 'Ví dụ: Bình bột MFZ4', fullWidth: true },
      { key: 'servicedOn', label: 'Ngày nạp sạc, kiểm định hoặc mua mới', type: 'date', required: true, rule: 'PAST' },
      { key: 'expiresAt', label: 'Hạn kiểm định mới', type: 'date', required: true, rule: 'FUTURE', after: 'servicedOn',
        highlight: true, hint: 'Ghi đúng theo tem dán trên bình.' },
    ],
  },
  WATER_SUPPLY: {
    title: 'Thông tin hệ thống cấp nước chữa cháy',
    fields: [
      { key: 'component', label: 'Hạng mục xử lý', type: 'select', required: true, options: [
        { value: 'MAIN_PUMP', label: 'Máy bơm chính' },
        { value: 'BACKUP_PUMP', label: 'Máy bơm dự phòng' },
        { value: 'WALL_OUTLET', label: 'Họng nước vách tường' },
        { value: 'HOSE_NOZZLE', label: 'Cuộn vòi, lăng phun' },
      ] },
      quantity('Số lượng đã xử lý'),
      { key: 'pressureBar', label: 'Áp lực đo được (bar)', type: 'number', required: false, min: 0.1, max: 40, integer: false, unit: 'bar',
        hint: 'Tiêu chí PC03: tại lăng phun từ 2,5 bar trở lên.' },
      testedOn,
    ],
  },
  ELECTRICAL: {
    title: 'Thông tin hệ thống điện',
    fields: [
      { key: 'component', label: 'Hạng mục xử lý', type: 'select', required: true, options: [
        { value: 'WIRING', label: 'Dây dẫn, ống bọc chống cháy' },
        { value: 'PANEL_BREAKER', label: 'Tủ điện, Aptomat' },
        { value: 'WARNING_SIGN', label: 'Biển cảnh báo nguy hiểm điện' },
        { value: 'AREA_CUTOFF', label: 'Ngắt nguồn điện khu vực' },
      ] },
      { key: 'acceptanceRecord', label: 'Có biên bản nghiệm thu điện', type: 'select', required: false,
        options: [{ value: 'YES', label: 'Có' }, { value: 'NO', label: 'Không' }] },
      { ...location, fullWidth: true },
    ],
  },
  DOCUMENTS: {
    title: 'Thông tin hồ sơ, văn bản',
    fields: [
      { key: 'docType', label: 'Loại hồ sơ', type: 'select', required: true, options: [
        { value: 'DESIGN_APPROVAL', label: 'Giấy chứng nhận thẩm duyệt thiết kế' },
        { value: 'ACCEPTANCE', label: 'Văn bản chấp thuận nghiệm thu' },
        { value: 'FIRE_PLAN', label: 'Phương án chữa cháy và CNCH' },
        { value: 'TRAINING_CERTIFICATE', label: 'Chứng nhận huấn luyện PCCC' },
      ] },
      { key: 'docNumber', label: 'Số văn bản', type: 'text', required: true, maxLength: 40 },
      { key: 'issuingAuthority', label: 'Cơ quan cấp', type: 'text', required: true, maxLength: 60, fullWidth: true },
      { key: 'issuedDate', label: 'Ngày cấp', type: 'date', required: true, rule: 'PAST' },
      { key: 'expiresAt', label: 'Hiệu lực đến', type: 'date', required: false, rule: 'FUTURE', after: 'issuedDate',
        highlight: true, hint: 'Bỏ trống nếu văn bản không ghi thời hạn.' },
    ],
  },
};

export const photoHints: Record<RemediationGroupCode, readonly string[]> = {
  EGRESS: ['Toàn cảnh lối đi hoặc cầu thang đã thông thoáng', 'Cửa thoát nạn ở trạng thái mở', 'Đèn Exit, đèn sự cố đang sáng'],
  ALARM: ['Màn hình tủ trung tâm không còn báo lỗi', 'Cận cảnh đầu báo, nút ấn hoặc chuông đã xử lý', 'Biên bản thử nghiệm hoặc bảo trì'],
  EXTINGUISHER: ['Toàn cảnh vị trí đặt bình', 'Cận cảnh kim đồng hồ áp suất ở vạch xanh', 'Tem kiểm định ghi rõ hạn trên bình', 'Hóa đơn nạp sạc hoặc mua bình'],
  WATER_SUPPLY: ['Toàn cảnh máy bơm hoặc họng nước đã xử lý', 'Đồng hồ áp lực khi vận hành thử', 'Cuộn vòi và lăng phun đủ bộ'],
  ELECTRICAL: ['Toàn cảnh tủ điện hoặc tuyến dây sau sửa', 'Cận cảnh Aptomat, ống bọc hoặc biển cảnh báo', 'Biên bản nghiệm thu điện (nếu có)'],
  DOCUMENTS: ['Trang đầu có số văn bản và ngày cấp', 'Trang có chữ ký, con dấu của cơ quan cấp', 'Trang ghi thời hạn hiệu lực (nếu có)'],
  GENERAL: ['Toàn cảnh khu vực đã khắc phục', 'Cận cảnh hạng mục đã khắc phục', 'Hóa đơn hoặc phiếu mua vật tư, thiết bị (nếu có)'],
};

export function getExtraBlock(group: RemediationGroupCode): ExtraRemediationBlock | null {
  return group === 'GENERAL' ? null : extraBlocks[group];
}
