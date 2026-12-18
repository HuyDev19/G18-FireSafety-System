import { useEffect } from 'react';
import { Building2, CalendarCheck2, MapPin, ShieldAlert, ShieldCheck, ShieldHalf, X } from 'lucide-react';
import type { RiskLevelCode } from '../../types/pccc.types';
import type { PublicFacilityStatus, PublicFacilitySummary } from './publicLookup.types';

const riskMeta: Record<
  RiskLevelCode,
  { label: string; badgeClass: string; guidance: string }
> = {
  LOW: {
    label: 'Nguy cơ Thấp (An toàn)',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    guidance: 'Cơ sở đáp ứng tốt các điều kiện an toàn PCCC theo kỳ kiểm tra gần nhất.',
  },
  MEDIUM: {
    label: 'Nguy cơ Trung bình',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    guidance: 'Cơ sở thuộc diện kiểm tra định kỳ 6 tháng/lần. Người dân lưu ý quan sát lối thoát nạn khi sử dụng dịch vụ.',
  },
  HIGH: {
    label: 'Nguy cơ Cao (Cần lưu ý)',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    guidance: 'Cơ sở thuộc nhóm nguy cơ cháy nổ cao hoặc đang trong diện giám sát khắc phục vi phạm PCCC.',
  },
};

const statusLabels: Record<PublicFacilityStatus, { label: string; className: string }> = {
  ACTIVE: { label: 'Đang hoạt động', className: 'bg-blue-50 text-blue-800 border-blue-200' },
  SUSPENDED: { label: 'Tạm đình chỉ', className: 'bg-orange-50 text-orange-800 border-orange-200' },
  CLOSED: { label: 'Ngừng hoạt động', className: 'bg-slate-100 text-slate-700 border-slate-200' },
};

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function formatDate(iso: string | null): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return 'Chưa cập nhật';
  return dateFormat.format(new Date(iso));
}

interface Props {
  facility: PublicFacilitySummary;
  onClose: () => void;
}

export function PublicFacilityDetailModal({ facility, onClose }: Props) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const risk = riskMeta[facility.riskLevel];
  const status = statusLabels[facility.status];
  const fullAddress = [facility.address, facility.ward, facility.district, facility.province]
    .filter((part) => part.trim().length > 0)
    .join(', ');

  return (
    <div
      className="fixed inset-0 z-[2000] flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="public-facility-modal-title"
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-[#dbe3ef] bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/80 px-5 py-4">
          <div className="min-w-0">
            <span className="inline-block text-xs font-semibold text-slate-500">
              Mã cơ sở: {facility.code}
            </span>
            <h2
              id="public-facility-modal-title"
              className="mt-0.5 text-lg font-bold text-[#0d3b6e] leading-snug"
            >
              {facility.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng phiếu thông tin công khai"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 px-5 py-4 text-sm text-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${risk.badgeClass}`}
            >
              {facility.riskLevel === 'HIGH' ? (
                <ShieldAlert className="h-3.5 w-3.5" />
              ) : facility.riskLevel === 'MEDIUM' ? (
                <ShieldHalf className="h-3.5 w-3.5" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              {risk.label}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${status.className}`}
            >
              {status.label}
            </span>
          </div>

          <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            <div className="flex items-start gap-3 px-4 py-3">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div>
                <dt className="text-xs font-medium text-slate-500">Loại hình cơ sở</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{facility.facilityTypeName}</dd>
              </div>
            </div>
            <div className="flex items-start gap-3 px-4 py-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div>
                <dt className="text-xs font-medium text-slate-500">Địa chỉ</dt>
                <dd className="mt-0.5 text-slate-900">{fullAddress || 'Chưa cập nhật'}</dd>
              </div>
            </div>
            <div className="flex items-start gap-3 px-4 py-3">
              <CalendarCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div>
                <dt className="text-xs font-medium text-slate-500">Kỳ kiểm tra gần nhất</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {formatDate(facility.lastInspectedAt)}
                </dd>
              </div>
            </div>
          </dl>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Khuyến nghị an toàn PCCC
            </p>
            <p className="mt-1 text-sm text-slate-700 leading-relaxed">{risk.guidance}</p>
          </div>

          <p className="text-xs text-slate-500">
            Thông tin cá nhân của chủ cơ sở (số điện thoại, email) và hồ sơ nghiệp vụ nội bộ được ẩn
            theo quy định bảo mật dữ liệu công khai.
          </p>
        </div>

        <div className="flex shrink-0 justify-end border-t border-slate-200 bg-slate-50/70 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[42px] sm:min-h-0 rounded-lg bg-[#0d3b6e] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0a2f58]"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
