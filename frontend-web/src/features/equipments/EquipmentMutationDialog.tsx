import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { EquipmentApiError, getEquipmentsByFacility } from './equipments.api';
import {
  createEquipment,
  deleteEquipment,
  getEquipmentById,
  isEquipmentRequestUncertain,
  updateEquipment,
} from './equipmentMutations.api';
import type { Equipment, EquipmentFieldErrors, EquipmentMutationSuccess } from './equipments.types';
import { EquipmentDialogShell } from './EquipmentDialogShell';
import { EquipmentReconciliationPanel } from './EquipmentReconciliationPanel';
import {
  EquipmentMutationFields,
  type EquipmentFacilityChoice,
  type EquipmentFormValues,
} from './EquipmentMutationFields';
import {
  emptyReconciliation,
  initialValues,
  isPossibleCreateMatch,
  matchesUpdate,
  payloadFields,
  successFromDelete,
  successFromMutation,
  validate,
} from './equipmentMutation.helpers';
import type { DialogMode, EquipmentMutationAttempt as Attempt, Reconciliation } from './equipmentMutation.helpers';
import './equipments.css';
import './equipmentMutations.css';

interface EquipmentMutationDialogProps {
  mode: DialogMode;
  equipment?: Equipment;
  defaultFacility?: EquipmentFacilityChoice | null;
  fixedFacility?: EquipmentFacilityChoice;
  onClose: () => void;
  onSuccess: (result: EquipmentMutationSuccess) => void;
  onDataReload: () => void;
}

export function EquipmentMutationDialog({
  mode,
  equipment,
  defaultFacility,
  fixedFacility,
  onClose,
  onSuccess,
  onDataReload,
}: EquipmentMutationDialogProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const userId = useAuthStore((state) => state.user?.id);
  const token = useAuthStore((state) => state.token);
  const sessionRef = useRef({ userId, token });
  const onCloseRef = useRef(onClose);
  const requestPendingRef = useRef(false);
  const attemptRef = useRef<Attempt | null>(null);
  const [values, setValues] = useState(() => initialValues(mode, equipment, fixedFacility ?? defaultFacility));
  const [fieldErrors, setFieldErrors] = useState<EquipmentFieldErrors>({});
  const [invalidDateDrafts, setInvalidDateDrafts] = useState<Partial<Record<'installedAt' | 'lastInspectedAt' | 'expiresAt', boolean>>>({});
  const [errorMessage, setErrorMessage] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [reconciliation, setReconciliation] = useState<Reconciliation>(emptyReconciliation);
  const [acknowledged, setAcknowledged] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);
  const busy = isSubmitting || isReconciling;
  const isEditingFields = mode === 'create' || mode === 'edit';
  onCloseRef.current = onClose;

  useEffect(() => {
    if (sessionRef.current.userId !== userId || sessionRef.current.token !== token) {
      sessionRef.current = { userId, token };
      onCloseRef.current();
    }
  }, [userId, token]);

  function closeOnSuccess(result: EquipmentMutationSuccess) {
    onSuccess(result);
    onClose();
  }

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (requestPendingRef.current) return;
    if (isEditingFields && !uncertain) {
      const nextErrors = validate(values, mode, equipment);
      if (invalidDateDrafts.installedAt) nextErrors.installedAt = 'Ngày lắp đặt không hợp lệ.';
      if (invalidDateDrafts.lastInspectedAt) nextErrors.lastInspectedAt = 'Ngày kiểm định không hợp lệ.';
      if (invalidDateDrafts.expiresAt) nextErrors.expiresAt = 'Vui lòng nhập hạn kiểm định hợp lệ.';
      setFieldErrors(nextErrors);
      if (Object.keys(nextErrors).length) {
        window.requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
        return;
      }
    }

    setErrorMessage('');
    setFieldErrors({});
    setIsSubmitting(true);
    requestPendingRef.current = true;
    try {
      if (mode === 'delete') {
        if (!equipment) throw new EquipmentApiError('BAD_REQUEST');
        const attempt: Attempt = { mode: 'delete', equipmentId: equipment.id, facilityId: equipment.facilityId };
        attemptRef.current = attempt;
        const result = await deleteEquipment(equipment.id);
        closeOnSuccess(successFromDelete(result));
      } else if (mode === 'create') {
        const facilityId = fixedFacility?.id ?? values.facility?.id;
        if (!facilityId) return;
        const input = { ...payloadFields(values), facilityId };
        const attempt: Attempt = { mode: 'create', input };
        attemptRef.current = attempt;
        closeOnSuccess(successFromMutation(mode, await createEquipment(input)));
      } else {
        if (!equipment) throw new EquipmentApiError('BAD_REQUEST');
        const input = payloadFields(values);
        const attempt: Attempt = {
          mode: 'edit',
          equipmentId: equipment.id,
          facilityId: equipment.facilityId,
          input,
        };
        attemptRef.current = attempt;
        closeOnSuccess(successFromMutation(mode, await updateEquipment(equipment.id, input)));
      }
    } catch (error: unknown) {
      const apiError = error instanceof EquipmentApiError ? error : new EquipmentApiError('UNKNOWN');
      if (isEquipmentRequestUncertain(apiError)) {
        setUncertain(true);
        setReconciliation(emptyReconciliation);
        setAcknowledged(false);
        setErrorMessage(`${apiError.message} Không tự gửi lại để tránh tạo thay đổi trùng lặp.`);
      } else {
        setUncertain(false);
        setReconciliation(emptyReconciliation);
        setAcknowledged(false);
        setFieldErrors(apiError.fieldErrors);
        if (apiError.code === 'CONFLICT' && mode !== 'delete') {
          setFieldErrors((current) => ({ ...current, qrCode: apiError.message }));
        }
        setErrorMessage(apiError.message);
      }
    } finally {
      requestPendingRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function reconcile() {
    const attempt = attemptRef.current;
    if (!attempt || requestPendingRef.current) return;
    requestPendingRef.current = true;
    setIsReconciling(true);
    setReconciliation({ phase: 'loading', matches: [], canResubmit: false });
    setErrorMessage('');
    setAcknowledged(false);
    const currentSession = { userId, token };
    try {
      if (attempt.mode === 'create') {
        const search = attempt.input.serialNo || attempt.input.name;
        const page = await getEquipmentsByFacility(attempt.input.facilityId, { page: 1, limit: 100, search });
        if (useAuthStore.getState().user?.id !== currentSession.userId
          || useAuthStore.getState().token !== currentSession.token) throw new EquipmentApiError('SESSION_CHANGED');
        onDataReload();
        const possibleMatches = page.data.filter((item) => isPossibleCreateMatch(item, attempt.input));
        setReconciliation({
          phase: 'ready',
          matches: possibleMatches,
          total: page.meta.total,
          canResubmit: true,
        });
      } else {
        const latest = await getEquipmentById(attempt.equipmentId);
        if (useAuthStore.getState().user?.id !== currentSession.userId
          || useAuthStore.getState().token !== currentSession.token) throw new EquipmentApiError('SESSION_CHANGED');
        onDataReload();
        if (attempt.mode === 'edit' && matchesUpdate(latest, attempt.input)) {
          closeOnSuccess({ action: 'updated', facilityId: attempt.facilityId, equipmentId: attempt.equipmentId });
          return;
        }
        setReconciliation({
          phase: 'ready',
          equipment: latest,
          matches: [],
          canResubmit: true,
          message: attempt.mode === 'delete'
            ? 'Thiết bị vẫn còn trong dữ liệu mới tải.'
            : 'Dữ liệu mới tải chưa khớp hoàn toàn với nội dung vừa gửi.',
        });
      }
    } catch (error: unknown) {
      const apiError = error instanceof EquipmentApiError ? error : new EquipmentApiError('UNKNOWN');
      if (attempt.mode === 'delete' && apiError.code === 'NOT_FOUND') {
        if (useAuthStore.getState().user?.id !== currentSession.userId
          || useAuthStore.getState().token !== currentSession.token) return;
        onDataReload();
        closeOnSuccess({ action: 'deleted', facilityId: attempt.facilityId, equipmentId: attempt.equipmentId });
        return;
      }
      if (attempt.mode === 'edit' && apiError.code === 'NOT_FOUND') {
        if (useAuthStore.getState().user?.id !== currentSession.userId
          || useAuthStore.getState().token !== currentSession.token) return;
        onDataReload();
        setReconciliation({
          phase: 'ready',
          matches: [],
          canResubmit: false,
          message: 'Thiết bị không còn tồn tại trong dữ liệu mới tải; không thể gửi lại thao tác cập nhật.',
        });
        return;
      }
      setReconciliation({
        phase: 'error',
        matches: [],
        canResubmit: false,
        message: apiError.message,
      });
    } finally {
      requestPendingRef.current = false;
      setIsReconciling(false);
    }
  }

  function changeValue<Key extends keyof EquipmentFormValues>(key: Key, value: EquipmentFormValues[Key]) {
    setValues((current) => ({ ...current, [key]: value }));
    const errorKey = key === 'facility' ? 'facilityId' : key;
    setFieldErrors((current) => ({ ...current, [errorKey]: undefined }));
  }

  function changeDateDraftValidity(field: 'installedAt' | 'lastInspectedAt' | 'expiresAt', invalid: boolean) {
    setInvalidDateDrafts((current) => ({ ...current, [field]: invalid }));
    if (!invalid) setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  const title = mode === 'create' ? 'Thêm thiết bị PCCC'
    : mode === 'edit' ? 'Cập nhật thiết bị PCCC' : 'Xóa thiết bị PCCC';
  const description = mode === 'create'
    ? 'Nhập thông tin thiết bị và cơ sở quản lý.'
    : mode === 'edit'
      ? 'Thông tin tùy chọn để trống sẽ được xóa; ngày đã lưu không thể xóa bằng biểu mẫu này.'
      : 'Thao tác xóa sẽ cập nhật lại điểm rủi ro của cơ sở.';

  return (
    <EquipmentDialogShell title={title} description={description} onClose={onClose} canClose={!busy}>
      {isEditingFields && (
        <form ref={formRef} className="equipment-dialog-form" onSubmit={(event) => void submit(event)} noValidate>
          <div className="equipment-dialog-body">
            <EquipmentMutationFields mode={mode} values={values} errors={fieldErrors}
              fixedFacility={fixedFacility} disabled={uncertain || busy} onChange={changeValue}
              onDateDraftValidityChange={changeDateDraftValidity} />
            {errorMessage && <p className="equipment-dialog-alert" role="alert"><AlertCircle size={18} aria-hidden="true" />{errorMessage}</p>}
            {uncertain && <EquipmentReconciliationPanel state={reconciliation} acknowledged={acknowledged}
              onAcknowledge={setAcknowledged} onCheck={() => void reconcile()} />}
          </div>
          <footer className="equipment-dialog-actions">
            <button type="button" className="equipments-button" onClick={onClose} disabled={busy}>Hủy</button>
            {uncertain ? (
              <button type="button" className="equipments-button equipment-dialog-primary" disabled={busy
                || reconciliation.phase !== 'ready' || !reconciliation.canResubmit || !acknowledged}
                onClick={() => void submit()}>
                {busy ? <Loader2 className="equipment-dialog-spinner" size={17} aria-hidden="true" /> : <RotateCcw size={17} aria-hidden="true" />}
                Gửi lại thủ công
              </button>
            ) : (
              <button type="submit" className="equipments-button equipment-dialog-primary" disabled={busy}>
                {busy && <Loader2 className="equipment-dialog-spinner" size={17} aria-hidden="true" />}
                {mode === 'create' ? 'Thêm thiết bị' : 'Lưu thay đổi'}
              </button>
            )}
          </footer>
        </form>
      )}
      {mode === 'delete' && (
        <div className="equipment-dialog-form">
          <div className="equipment-dialog-body">
            <p className="equipment-delete-confirmation">
              Bạn có chắc muốn xóa <strong>{equipment?.name ?? 'thiết bị này'}</strong>? Thao tác này không thể hoàn tác.
            </p>
            {errorMessage && <p className="equipment-dialog-alert" role="alert"><AlertCircle size={18} aria-hidden="true" />{errorMessage}</p>}
            {uncertain && <EquipmentReconciliationPanel state={reconciliation} acknowledged={acknowledged}
              onAcknowledge={setAcknowledged} onCheck={() => void reconcile()} />}
          </div>
          <footer className="equipment-dialog-actions">
            <button type="button" className="equipments-button" onClick={onClose} disabled={busy}>Hủy</button>
            {uncertain ? (
              <button type="button" className="equipments-button equipment-dialog-danger" disabled={busy
                || reconciliation.phase !== 'ready' || !reconciliation.canResubmit || !acknowledged}
                onClick={() => void submit()}>
                <RotateCcw size={17} aria-hidden="true" />Gửi lại thủ công
              </button>
            ) : (
              <button type="button" className="equipments-button equipment-dialog-danger" disabled={busy}
                onClick={() => void submit()}>
                {busy ? <Loader2 className="equipment-dialog-spinner" size={17} aria-hidden="true" /> : <Trash2 size={17} aria-hidden="true" />}
                Xóa thiết bị
              </button>
            )}
          </footer>
        </div>
      )}
    </EquipmentDialogShell>
  );
}
