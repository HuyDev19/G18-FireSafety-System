import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import type { UserProfile } from '../../types/pccc.types';
import { canImportFacilitiesExcel } from './facilitiesExcel.helpers';
import {
  commitFacilityImport,
  downloadFacilityImportTemplate,
  FACILITY_IMPORT_TEMPLATE_FILENAME,
  FacilityImportApiError,
  previewFacilityImport,
  validateFacilityImportFile,
} from './facilitiesExcel.api';
import type {
  ExcelRowError,
  FacilityImportPreview,
  FacilityImportValidationSummary,
} from './facilitiesExcel.types';
import { FacilitiesExcelFileStage } from './FacilitiesExcelFileStage';
import type { FacilitiesExcelOperation } from './FacilitiesExcelFileStage';
import { FacilitiesExcelDialogShell } from './FacilitiesExcelDialogShell';
import { FacilitiesExcelImportFooter } from './FacilitiesExcelImportFooter';
import './facilitiesExcel.css';

type Stage = 'file' | 'preview' | 'complete' | 'uncertain';

interface PreviewOwnership {
  file: File;
  user: UserProfile | null;
  token: string | null;
}

interface FacilitiesExcelImportDialogProps {
  onClose: () => void;
  onImportComplete: (importedCount: number) => void;
  onImportOutcomeUnknown: () => void;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof FacilityImportApiError ? error.message : fallback;
}

function isUncertainCommit(error: unknown): boolean {
  return error instanceof FacilityImportApiError
    && ['NETWORK_ERROR', 'TIMEOUT', 'SERVER_ERROR', 'MALFORMED_RESPONSE', 'UNKNOWN'].includes(error.code);
}

export function FacilitiesExcelImportDialog({
  onClose,
  onImportComplete,
  onImportOutcomeUnknown,
}: FacilitiesExcelImportDialogProps) {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const fileInputId = useId();
  const outcomeRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const operationRef = useRef<FacilitiesExcelOperation>(null);
  const objectUrlRef = useRef<string | null>(null);
  const sequenceRef = useRef(0);
  const onCloseRef = useRef(onClose);
  const onCompleteRef = useRef(onImportComplete);
  const onUnknownRef = useRef(onImportOutcomeUnknown);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [preview, setPreview] = useState<FacilityImportPreview | null>(null);
  const [previewOwnership, setPreviewOwnership] = useState<PreviewOwnership | null>(null);
  const [commitErrors, setCommitErrors] = useState<ExcelRowError[]>([]);
  const [commitValidation, setCommitValidation] = useState<FacilityImportValidationSummary | undefined>();
  const [commitErrorMessage, setCommitErrorMessage] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>('file');
  const [operation, setOperation] = useState<FacilitiesExcelOperation>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importedCount, setImportedCount] = useState<number | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const canImport = canImportFacilitiesExcel(user?.role);
  const canClose = operation !== 'commit';
  onCloseRef.current = onClose;
  onCompleteRef.current = onImportComplete;
  onUnknownRef.current = onImportOutcomeUnknown;

  useEffect(() => {
    if (!canImport) onCloseRef.current();
  }, [canImport]);

  useEffect(() => {
    return () => {
      requestRef.current?.abort();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const unsubscribe = useAuthStore.subscribe((session) => {
      if (session.user !== user || session.token !== token) {
        controller.abort();
        onCloseRef.current();
      }
    });
    return () => {
      unsubscribe();
      controller.abort();
    };
  }, [user, token]);

  useEffect(() => {
    if (stage === 'complete' || stage === 'uncertain') outcomeRef.current?.focus();
  }, [stage]);

  function startOperation(next: Exclude<FacilitiesExcelOperation, null>): { controller: AbortController; sequence: number } | null {
    if (operationRef.current !== null) return null;
    const controller = new AbortController();
    const sequence = ++sequenceRef.current;
    requestRef.current = controller;
    operationRef.current = next;
    setOperation(next);
    setNotice(null);
    return { controller, sequence };
  }

  function isCurrent(controller: AbortController, sequence: number): boolean {
    return requestRef.current === controller && sequenceRef.current === sequence
      && !controller.signal.aborted
      && useAuthStore.getState().user === user
      && useAuthStore.getState().token === token;
  }

  function endOperation(controller: AbortController, sequence: number): void {
    if (requestRef.current !== controller || sequenceRef.current !== sequence) return;
    requestRef.current = null;
    operationRef.current = null;
    setOperation(null);
  }

  async function handleDownload(): Promise<void> {
    if (operationRef.current !== null) return;
    setDownloadError(null);
    const started = startOperation('download');
    if (!started) return;
    const { controller, sequence } = started;
    try {
      const blob = await downloadFacilityImportTemplate(controller.signal);
      if (!isCurrent(controller, sequence)) return;
      const objectUrl = URL.createObjectURL(blob);
      objectUrlRef.current = objectUrl;
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = FACILITY_IMPORT_TEMPLATE_FILENAME;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
        if (objectUrlRef.current === objectUrl) objectUrlRef.current = null;
      }, 0);
    } catch (error) {
      if (isCurrent(controller, sequence) && !(error instanceof FacilityImportApiError && error.code === 'CANCELED')) {
        setDownloadError(errorMessage(error, 'Không thể tải file Excel mẫu.'));
      }
    } finally {
      endOperation(controller, sequence);
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (operationRef.current === 'preview') {
      requestRef.current?.abort();
      requestRef.current = null;
      operationRef.current = null;
      sequenceRef.current += 1;
      setOperation(null);
    }
    setSelectedFile(file);
    setPreview(null);
    setPreviewOwnership(null);
    setCommitErrors([]);
    setCommitValidation(undefined);
    setCommitErrorMessage(null);
    setNotice(null);
    setStage('file');
    setFileError(validateFacilityImportFile(file));
  }

  async function handlePreview(): Promise<void> {
    const validationMessage = validateFacilityImportFile(selectedFile);
    setFileError(validationMessage);
    if (!selectedFile || validationMessage || operationRef.current !== null) return;
    const file = selectedFile;
    const started = startOperation('preview');
    if (!started) return;
    const { controller, sequence } = started;
    setPreview(null);
    setPreviewOwnership(null);
    setCommitErrors([]);
    setCommitValidation(undefined);
    setCommitErrorMessage(null);
    try {
      const result = await previewFacilityImport(file, controller.signal);
      if (!isCurrent(controller, sequence)) return;
      setPreview(result);
      setPreviewOwnership({ file, user, token });
      setStage('preview');
    } catch (error) {
      if (isCurrent(controller, sequence) && !(error instanceof FacilityImportApiError && error.code === 'CANCELED')) {
        setNotice(errorMessage(error, 'Không thể kiểm tra dữ liệu trong file.'));
      }
    } finally {
      endOperation(controller, sequence);
    }
  }

  const commitEligible = !!preview && !!selectedFile && !!previewOwnership
    && previewOwnership.file === selectedFile && previewOwnership.user === user && previewOwnership.token === token
    && preview.invalidCount === 0 && preview.validCount === preview.totalRows
    && preview.validRows.length === preview.totalRows && preview.errors.length === 0
    && commitErrors.length === 0 && !commitErrorMessage && operation === null;

  async function handleCommit(): Promise<void> {
    if (!commitEligible || !selectedFile || operationRef.current !== null) return;
    const file = selectedFile;
    const started = startOperation('commit');
    if (!started) return;
    const { controller, sequence } = started;
    setNotice(null);
    try {
      const result = await commitFacilityImport(file, controller.signal);
      if (!isCurrent(controller, sequence)) return;
      setImportedCount(result.importedCount);
      setStage('complete');
      onCompleteRef.current(result.importedCount);
    } catch (error) {
      if (!isCurrent(controller, sequence)
        || (error instanceof FacilityImportApiError && error.code === 'CANCELED')) return;
      if (isUncertainCommit(error)) {
        setStage('uncertain');
        setNotice('Chưa xác định được kết quả nhập. Danh sách cơ sở sẽ được tải lại; hãy kiểm tra dữ liệu trước khi gửi lại file.');
        onUnknownRef.current();
      } else {
        const apiError = error instanceof FacilityImportApiError ? error : null;
        setCommitErrors(apiError?.rowErrors ?? []);
        setCommitValidation(apiError?.validation);
        setCommitErrorMessage(errorMessage(error, 'Không thể xác nhận nhập file.'));
      }
    } finally {
      endOperation(controller, sequence);
    }
  }

  if (!canImport) return null;

  return (
    <FacilitiesExcelDialogShell
      expanded={stage === 'preview'}
      title="Nhập cơ sở từ Excel"
      description="Tải mẫu, kiểm tra dữ liệu rồi xác nhận nhập cơ sở."
      canClose={canClose}
      busy={operation === 'preview' || operation === 'commit'}
      onClose={onClose}
      footer={<FacilitiesExcelImportFooter
        canClose={canClose}
        showCommit={stage === 'preview'}
        showPreview={stage === 'file'}
        isChecking={operation === 'preview'}
        previewEnabled={!!selectedFile && !fileError && operation === null}
        onPreview={() => void handlePreview()}
        isCommitting={operation === 'commit'}
        commitEnabled={commitEligible && operation === null}
        completed={stage === 'complete' || stage === 'uncertain'}
        onClose={onClose}
        onCommit={() => void handleCommit()}
      />}
    >
          {stage === 'file' || stage === 'preview' ? (
            <FacilitiesExcelFileStage
              fileInputId={fileInputId}
              selectedFile={selectedFile}
              fileError={fileError}
              downloadError={downloadError}
              notice={stage === 'file' ? notice : null}
              operation={operation}
              preview={stage === 'preview' ? preview : null}
              commitErrors={commitErrors}
              commitErrorMessage={commitErrorMessage}
              commitValidation={commitValidation}
              onDownload={() => void handleDownload()}
              onFileChange={handleFileChange}
            />
          ) : stage === 'complete' ? (
            <div ref={outcomeRef} className="fac-excel-outcome" role="status" tabIndex={-1}>
              <CheckCircle2 size={34} aria-hidden="true" />
              <h3>Đã nhập cơ sở thành công</h3>
              <p>{importedCount ?? 0} cơ sở đã được nhập.</p>
              <p>Danh sách cơ sở sẽ được cập nhật.</p>
            </div>
          ) : (
            <div ref={outcomeRef} className="fac-excel-outcome fac-excel-outcome-warning" role="alert" tabIndex={-1}>
              <AlertCircle size={34} aria-hidden="true" />
              <h3>Cần kiểm tra kết quả nhập</h3>
              <p>{notice}</p>
              <p>Không gửi lại file trước khi kiểm tra danh sách cơ sở.</p>
            </div>
          )}
    </FacilitiesExcelDialogShell>
  );
}
