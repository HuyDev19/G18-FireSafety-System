import { Loader2, RefreshCw } from 'lucide-react';
import type { Equipment } from './equipments.types';
import type { Reconciliation } from './equipmentMutation.helpers';

export function EquipmentReconciliationPanel({
  state,
  acknowledged,
  onAcknowledge,
  onCheck,
}: {
  state: Reconciliation;
  acknowledged: boolean;
  onAcknowledge: (value: boolean) => void;
  onCheck: () => void;
}) {
  return (
    <section className="equipment-reconciliation" aria-live="polite">
      <h3>Kiểm tra dữ liệu trước khi gửi lại</h3>
      {state.phase === 'idle' || state.phase === 'error' ? (
        <>
          {state.phase === 'error' && <p role="alert">{state.message}</p>}
          <button type="button" className="equipments-button" onClick={onCheck}>
            <RefreshCw size={16} aria-hidden="true" />Tải lại dữ liệu để kiểm tra
          </button>
        </>
      ) : state.phase === 'loading' ? (
        <p role="status"><Loader2 className="equipment-dialog-spinner" size={17} aria-hidden="true" />Đang tải dữ liệu mới nhất…</p>
      ) : (
        <>
          <p>{state.message ?? 'Đã tải dữ liệu mới nhất. Kiểm tra các kết quả dưới đây trước khi quyết định.'}</p>
          {state.equipment && <EquipmentSummary equipment={state.equipment} />}
          {state.matches.length > 0 && (
            <ul className="equipment-reconciliation-matches">
              {state.matches.map((item) => (
                <li key={item.id}>
                  <strong>{item.name}</strong>
                  <span>{item.categoryCode} · {item.serialNo || item.locationNote}</span>
                </li>
              ))}
            </ul>
          )}
          {state.total !== undefined && state.total > 100 && (
            <p>Kết quả có phân trang; đang kiểm tra trong 100 bản ghi đầu tiên của truy vấn.</p>
          )}
          {state.canResubmit && (
            <label className="equipment-reconciliation-acknowledge">
              <input type="checkbox" checked={acknowledged} onChange={(event) => onAcknowledge(event.target.checked)} />
              Tôi đã kiểm tra dữ liệu mới tải và xác nhận muốn gửi lại thao tác này.
            </label>
          )}
        </>
      )}
    </section>
  );
}

function EquipmentSummary({ equipment }: { equipment: Equipment }) {
  return (
    <div className="equipment-reconciliation-record">
      <strong>{equipment.name}</strong>
      <span>{equipment.categoryCode} · {equipment.serialNo || 'Chưa có số sê-ri'}</span>
      <span>{equipment.locationNote || 'Chưa cập nhật vị trí'}</span>
    </div>
  );
}
