import { useCallback, useState } from 'react';
import type { RoleCode } from '../../../types/pccc.types';
import { dateText, LoadStatus, Modal, primary } from './Controls';
import { EvidenceGallery } from './EvidenceGallery';
import { FacilityRiskSummary } from './FacilityRiskSummary';
import { resolveViolationGroup } from './remediation/remediation.groups';
import { OwnerRemediationWizard } from './remediation/OwnerRemediationWizard';
import { RemediationReports } from './remediation/RemediationReports';
import { RiskChangeNotice } from './RiskChangeNotice';
import { VerifyResolvePanel } from './VerifyResolvePanel';
import { ViolationTimeline } from './ViolationTimeline';
import { useRemote } from './useRemote';
import { getDetail } from './violations.api';
import { getOverdueDays, officerRoles, severityLabels, statusLabels } from './violations.types';
import type { RiskChange } from './violations.types';

export function ViolationDetailDialog({
  id,
  role,
  startReport = false,
  onClose,
  onChange,
}: {
  id: string;
  role: RoleCode;
  startReport?: boolean;
  onClose: () => void;
  onChange: () => void;
}) {
  const load = useCallback((signal: AbortSignal) => getDetail(id, signal), [id]);
  const detail = useRemote(load, true);
  const [busy, setBusy] = useState(false);
  const [wizard, setWizard] = useState<'report' | 'extra' | undefined>(startReport ? 'report' : undefined);
  const [notice, setNotice] = useState<{ message: string; risk: RiskChange | null }>();
  const [stale, setStale] = useState('');

  const item = detail.value;
  const isOwner = role === 'OWNER';
  const isOfficer = officerRoles.includes(role);

  function reload() {
    detail.refresh();
    onChange();
  }

  function reviewed(risk: RiskChange | null) {
    setStale('');
    setNotice({
      message: risk
        ? 'Đã nghiệm thu khắc phục.'
        : 'Đã trả vi phạm về trạng thái Cần khắc phục, điểm rủi ro không đổi.',
      risk,
    });
    reload();
  }

  const footer = item && (
    <>
      {isOfficer && item.status === 'FIXING' && (
        <VerifyResolvePanel
          item={item}
          setBusy={setBusy}
          onResult={reviewed}
          onStale={(message) => {
            setStale(message);
            reload();
          }}
        />
      )}
      {isOwner && item.status !== 'RESOLVED' && !wizard && (
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className={primary}
            onClick={() => setWizard(item.status === 'FIXING' ? 'extra' : 'report')}
          >
            {item.status === 'FIXING'
              ? 'Bổ sung ảnh minh chứng'
              : item.resolutionNote
                ? 'Báo cáo lại'
                : 'Báo cáo khắc phục'}
            {item.status === 'OVERDUE' && ' · Nộp muộn'}
          </button>
        </div>
      )}
    </>
  );

  const hasFooter = Boolean(
    item && ((isOfficer && item.status === 'FIXING') || (isOwner && item.status !== 'RESOLVED' && !wizard)),
  );

  return (
    <Modal
      title="Chi tiết vi phạm PCCC"
      size="large"
      busy={busy}
      onClose={onClose}
      footer={hasFooter ? footer : undefined}
    >
      {notice && <RiskChangeNotice {...notice} verification />}
      {stale && (
        <p role="alert" className="rounded bg-amber-50 p-3 text-sm text-amber-950">
          {stale}
        </p>
      )}
      <LoadStatus loading={!item && detail.loading} error={detail.error} retry={detail.refresh} />

      {item && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-5 lg:col-span-5">
            <header className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-medium text-slate-600">
                {item.facility.code} · {item.facility.name}
              </p>
              <h3 className="break-words text-base font-semibold text-slate-900">{item.description}</h3>
              <p className="text-sm text-slate-800">
                {severityLabels[item.severity]} · <strong>{statusLabels[item.status]}</strong> · Hạn{' '}
                {dateText(item.deadline)}
              </p>
              {item.legalBasis && <p className="break-words text-sm text-slate-700">Căn cứ pháp lý: {item.legalBasis}</p>}
              {item.actionTaken && <p className="break-words text-sm text-slate-700">Biện pháp yêu cầu: {item.actionTaken}</p>}
            </header>

            {item.status === 'OVERDUE' && (
              <p className="rounded-md bg-red-50 p-3 text-sm text-red-900">
                Quá hạn {getOverdueDays(item.deadline)} ngày.{' '}
                {isOwner ? 'Bạn có thể nộp báo cáo khắc phục muộn.' : 'Đang chờ chủ cơ sở nộp minh chứng muộn.'}
              </p>
            )}
            {isOfficer && item.status === 'OPEN' && (
              <p className="rounded-md bg-blue-50 p-3 text-sm text-blue-900">
                Đang chờ chủ cơ sở nộp minh chứng.
              </p>
            )}
            {isOwner && wizard && item.status === 'RESOLVED' && (
              <p role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-950">
                Cán bộ đã nghiệm thu đạt vi phạm này trong lúc bạn đang bổ sung ảnh. Ảnh chưa gửi sẽ không được lưu
                và bạn không cần làm gì thêm.
              </p>
            )}
            {isOwner && item.status === 'FIXING' && !notice && (
              <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-950">
                Đã gửi minh chứng, đang chờ cán bộ nghiệm thu.
              </p>
            )}

            <FacilityRiskSummary key={item.status + item.evidences.length} facilityId={item.facility.id} />
            <ViolationTimeline item={item} />
          </div>

          <div className="min-w-0 space-y-5 lg:col-span-7">
            {isOfficer && <RemediationReports evidences={item.evidences} deadline={item.deadline} />}
            <EvidenceGallery
              items={item.evidences}
              started={detail.started}
              refreshing={detail.loading}
              refresh={detail.refresh}
              hintGroup={isOwner && !wizard && item.status !== 'RESOLVED' ? resolveViolationGroup(item).code : undefined}
              showSubmitter={isOfficer}
            />
            {isOwner && wizard && item.status !== 'RESOLVED' && (
              <OwnerRemediationWizard
                item={item}
                supplement={wizard === 'extra'}
                setBusy={setBusy}
                onSaved={reload}
                onClose={() => setWizard(undefined)}
                onComplete={() => {
                  setWizard(undefined);
                  setNotice({
                    message:
                      'Đã gửi minh chứng, đang chờ cán bộ nghiệm thu. Hệ thống sẽ tính lại điểm khi nghiệm thu đạt.',
                    risk: null,
                  });
                  reload();
                }}
              />
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
