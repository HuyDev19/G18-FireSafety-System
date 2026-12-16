import { useState } from 'react';
import { Send } from 'lucide-react';
import { useAuthStore } from '../../../stores/useAuthStore';
import { LoadStatus, primary } from './Controls';
import { useRemote } from './useRemote';
import { getViolations } from './violations.api';
import { ViolationDetailDialog } from './ViolationDetailDialog';
import {
  createEmptyDraft,
  OwnerViolationAccordionItem,
} from './remediation/OwnerViolationAccordionItem';
import { useOwnerBatchRemediation } from './remediation/useOwnerBatchRemediation';

const rank = { OVERDUE: 0, OPEN: 1, FIXING: 2, RESOLVED: 3 };

async function loadOwnerList(signal: AbortSignal) {
  const query = { severity: '', status: '', limit: 100, page: 1 };
  const first = await getViolations(query, signal);
  const all = new Map(first.data.map(v => [v.id, v]));
  for (let page = 2; page <= first.meta.totalPages; page++) {
    const next = await getViolations({ ...query, page }, signal);
    next.data.forEach(v => all.set(v.id, v));
  }
  return [...all.values()].sort(
    (a, b) => rank[a.status] - rank[b.status] || Date.parse(a.deadline) - Date.parse(b.deadline),
  );
}

export function OwnerViolationView() {
  const ownerId = useAuthStore(state => state.user?.id ?? '');
  const list = useRemote(loadOwnerList, true);
  const [selectedId, setSelectedId] = useState<string>();
  const violations = list.value ?? [];

  const batch = useOwnerBatchRemediation({
    ownerId,
    violations,
    refreshList: list.refresh,
  });

  return (
    <section aria-label="Việc cần làm" className="w-full min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">Việc cần làm</h2>
          {batch.reportableCount > 0 && (
            <p className="text-sm text-slate-600" aria-live="polite">
              Tiến độ chuẩn bị báo cáo:{' '}
              <strong>
                {batch.readyCount}/{batch.reportableCount} đã sẵn sàng
              </strong>
            </p>
          )}
        </div>
        {batch.reportableCount > 0 && (
          <button
            type="button"
            className={primary}
            disabled={!batch.readyCount || batch.batchBusy || batch.sendingId !== null}
            onClick={() => void batch.sendAllReady()}
          >
            <Send aria-hidden="true" size={16} />
            {batch.batchBusy
              ? 'Đang gửi lần lượt…'
              : `Gửi tất cả vi phạm đã điền xong (${batch.readyCount})`}
          </button>
        )}
      </div>

      {batch.banner && (
        <p
          role={batch.banner.tone === 'error' ? 'alert' : 'status'}
          className={
            'rounded-lg border p-3 text-sm font-medium ' +
            (batch.banner.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900')
          }
        >
          {batch.banner.text}
        </p>
      )}

      <LoadStatus loading={list.loading && !list.value} retry={list.refresh} error={list.error} />

      {list.value && !violations.length && (
        <p className="rounded-lg border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          Chưa có vi phạm của cơ sở.
        </p>
      )}

      <div className="w-full space-y-4">
        {violations.map((v) => (
          <OwnerViolationAccordionItem
            key={v.id}
            violation={v}
            draft={batch.drafts[v.id] ?? createEmptyDraft()}
            expanded={Boolean(batch.expandedIds[v.id])}
            sendingThis={batch.sendingId === v.id}
            globalBusy={batch.batchBusy || (batch.sendingId !== null && batch.sendingId !== v.id)}
            existingCount={batch.existingCounts[v.id] ?? 0}
            justSubmitted={Boolean(batch.justSubmittedIds[v.id])}
            onToggle={() => batch.toggleAccordion(v)}
            onOpenDetail={() => setSelectedId(v.id)}
            onDraftChange={(updater) => batch.updateDraft(v.id, updater)}
            onSendSingle={(onlyKey) => void batch.sendSingle(v, onlyKey)}
          />
        ))}
      </div>

      {selectedId && (
        <ViolationDetailDialog
          key={selectedId}
          id={selectedId}
          role="OWNER"
          onClose={() => setSelectedId(undefined)}
          onChange={list.refresh}
        />
      )}
    </section>
  );
}
