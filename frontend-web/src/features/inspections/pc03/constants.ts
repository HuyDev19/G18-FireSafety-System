export type Result = 'PASS' | 'FAIL' | 'NA';

export const RESULTS: { value: Result; label: string; selected: string }[] = [
  { value: 'PASS', label: 'Đạt', selected: 'border-green-700 bg-green-700 text-white' },
  { value: 'FAIL', label: 'Không đạt', selected: 'border-red-700 bg-red-700 text-white' },
  { value: 'NA', label: 'KAD', selected: 'border-slate-700 bg-slate-700 text-white' },
];

// Labels for drafts created before G18-11A. The API supplies the current criteria and UUIDs.
export const LEGACY_CRITERIA = [
  ['TC-01', 'Lối đi, hành lang, cầu thang thoát nạn thông thoáng, không có vật cản trở.'],
  ['TC-02', 'Cửa thoát nạn mở theo chiều thoát, không khóa trái, tay nắm panic bar hoạt động tốt.'],
  ['TC-03', 'Đèn chiếu sáng sự cố và đèn Exit chỉ dẫn thoát nạn hoạt động bình thường khi mất điện lưới.'],
  ['TC-04', 'Tủ trung tâm báo cháy hoạt động bình thường, không hiển thị lỗi mất nguồn/mất zone.'],
  ['TC-05', 'Đầu báo khói/nhiệt không bị bám bụi bẩn, không bị che khuất trong bán kính 0.5m.'],
  ['TC-06', 'Nút ấn báo cháy khẩn cấp và chuông/còi báo động hoạt động tốt khi kích hoạt thử nghiệm.'],
  ['TC-07', 'Bình chữa cháy xách tay đủ số lượng, bố trí đúng vị trí, áp suất kim đồng hồ ở vạch xanh.'],
  ['TC-08', 'Hạn kiểm định và bảo dưỡng bình chữa cháy còn hiệu lực (< 12 tháng từ lần nạp sạc gần nhất).'],
  ['TC-09', 'Máy bơm chữa cháy chính và máy bơm dự phòng khởi động tự động bình thường khi tụt áp.'],
  ['TC-10', 'Họng nước vách tường có đủ cuộn vòi, lăng phun, áp lực nước tại lăng đạt chuẩn (>= 2.5 bar).'],
  ['TC-11', 'Hệ thống dây dẫn điện bọc ống chống cháy, không câu móc tùy tiện hoặc để trần tiếp xúc vật liệu dễ cháy.'],
  ['TC-12', 'Tủ điện có trang bị Aptomat chống giật, chống quá tải phù hợp công suất tiêu thụ thực tế.'],
  ['TC-13', 'Bố trí biển cảnh báo nguy hiểm điện và ngắt nguồn điện khu vực không sử dụng ngoài giờ làm việc.'],
  ['TC-14', 'Có Giấy chứng nhận thẩm duyệt thiết kế và Văn bản chấp thuận nghiệm thu PCCC theo quy định.'],
  ['TC-15', 'Phương án chữa cháy và cứu nạn cứu hộ (CNCH) của cơ sở được cấp có thẩm quyền phê duyệt.'],
  ['TC-16', 'Đội PCCC cơ sở được huấn luyện nghiệp vụ, có chứng nhận huấn luyện PCCC & CNCH còn hiệu lực.'],
] as const;
export type CriterionCode = typeof LEGACY_CRITERIA[number][0];

export const CHECKLIST_NOTE_EXAMPLES: Record<CriterionCode, string> = {
  'TC-01': 'Thùng hàng chắn một phần hành lang thoát nạn tầng 1.',
  'TC-02': 'Cửa thoát nạn phía sau bị khóa tại thời điểm kiểm tra.',
  'TC-03': 'Đèn Exit tại cầu thang tầng 2 không sáng khi thử mất điện.',
  'TC-04': 'Tủ báo cháy hiển thị lỗi tại khu vực kho thành phẩm.',
  'TC-05': 'Đầu báo khói số 03 bị hàng hóa xếp cao che khuất.',
  'TC-06': 'Còi báo động tại khu đóng gói không phát âm khi thử nút ấn.',
  'TC-07': 'Một bình chữa cháy ở cửa kho có kim áp suất ngoài vùng xanh.',
  'TC-08': 'Hai bình chữa cháy tại xưởng có tem bảo dưỡng đã hết hạn.',
  'TC-09': 'Bơm dự phòng không tự khởi động trong lần thử.',
  'TC-10': 'Họng nước vách tường tầng 1 thiếu lăng phun.',
  'TC-11': 'Dây điện tại khu đóng gói chưa được luồn ống bảo vệ.',
  'TC-12': 'Tủ điện khu kho thiếu thiết bị bảo vệ chống giật.',
  'TC-13': 'Tủ điện cạnh cửa kho chưa có biển cảnh báo.',
  'TC-14': 'Đại diện cơ sở chưa xuất trình văn bản chấp thuận nghiệm thu.',
  'TC-15': 'Đại diện cơ sở đã xuất trình phương án chữa cháy và CNCH.',
  'TC-16': 'Đã đối chiếu hồ sơ huấn luyện của đội PCCC cơ sở.',
};

export const EMPTY_FIELDS = {
  parentAgencyName: '',
  inspectingAgencyName: '',
  facilityName: '',
  facilityAddress: '',
  facilityManagerName: '',
  facilityStatement: '',
  previousRemediation: '',
  conclusion: '',
  recommendation: '',
  remediationDeadline: '',
  startedAt: '',
  finishedAt: '',
  copyCount: '',
};

export type Field = keyof typeof EMPTY_FIELDS;

export const FIELD_EXAMPLES: Record<Field, string> = {
  parentAgencyName: 'Công an Thành phố Hồ Chí Minh',
  inspectingAgencyName: 'Phòng Cảnh sát PCCC và CNCH',
  facilityName: 'Công ty Cổ phần Sản xuất Nhựa Duy Tân',
  facilityAddress: '298 Hồ Học Lãm, phường An Lạc, Thành phố Hồ Chí Minh',
  facilityManagerName: 'Công ty Cổ phần Sản xuất Nhựa Duy Tân',
  facilityStatement: 'Đại diện cơ sở trình bày đã tổ chức diễn tập PCCC cho nhân viên.',
  previousRemediation: 'Cơ sở đã di dời hàng hóa khỏi hành lang thoát nạn theo kiến nghị lần trước.',
  conclusion: 'Cơ sở cần khắc phục các tồn tại về phương tiện chữa cháy nêu trong biên bản.',
  recommendation: 'Nạp sạc các bình chữa cháy đã hết hạn và gửi ảnh minh chứng sau khi hoàn thành.',
  remediationDeadline: '26/11/2026',
  startedAt: '08:30 ngày 19/11/2026',
  finishedAt: '11:30 ngày 19/11/2026',
  copyCount: '3',
};

export const PERSON_EXAMPLES = {
  'thành viên đoàn': [
    { name: 'Nguyễn Văn A', title: 'Đội trưởng – Trưởng đoàn kiểm tra' },
    { name: 'Trần Thị B', title: 'Cán bộ Đội Công tác PCCC' },
  ],
  'người đại diện cơ sở': [
    { name: 'Lê Văn C', title: 'Tổng Giám đốc' },
    { name: 'Phạm Thị D', title: 'Trưởng phòng Hành chính – An toàn' },
  ],
};

export const INPUT = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm';
export const CARD = 'rounded-lg border border-slate-200 bg-white p-4';
export const BUTTON = 'rounded-md border border-slate-300 px-3 py-2 text-sm font-medium';
export const FIELD_INPUT = 'mt-1.5 block min-h-12 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 shadow-sm focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-200 aria-[invalid=true]:border-red-600 aria-[invalid=true]:bg-red-50 read-only:bg-slate-100 read-only:text-slate-700 disabled:bg-slate-100 disabled:text-slate-700';
export const FIELD_LABEL = 'block text-sm font-medium text-slate-800';
export const DETAIL_CARD = 'min-w-0 space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6';
export const STATUS_COLORS = {
  UNSTARTED: 'bg-slate-100 text-slate-700', DRAFT: 'bg-blue-50 text-blue-800', SUBMITTED: 'bg-amber-100 text-amber-900',
  APPROVED: 'bg-green-100 text-green-800', REJECTED: 'bg-red-100 text-red-800',
};
