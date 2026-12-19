import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ViolationApiError, type ViolationUploadInput } from './facilityViolations.types';
import { validateViolationUpload, VIOLATION_NOTE_MAX_LENGTH } from './facilityViolations.validation';

function fileSize(bytes: number): string {
  const value = bytes >= 1024 * 1024 ? bytes / (1024 * 1024) : bytes >= 1024 ? bytes / 1024 : bytes;
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value)
    + (bytes >= 1024 * 1024 ? ' MB' : bytes >= 1024 ? ' KB' : ' byte');
}

export function FacilityViolationUploadForm({ pending, blocked, onSubmit, onClose }: {
  pending: boolean; blocked: boolean; onSubmit: (input: ViolationUploadInput) => Promise<void>; onClose: () => void;
}) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ file?: string; note?: string }>({});
  useEffect(() => { fileRef.current?.focus(); }, []);
  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function chooseFile(next: File | null) {
    if (!next) return;
    try {
      validateViolationUpload({ file: next });
      setFile(next);
      setErrors((current) => ({ ...current, file: undefined }));
    } catch (error) {
      setFile(null);
      setErrors((current) => ({ ...current, file: error instanceof ViolationApiError ? error.message : 'Ảnh không hợp lệ.' }));
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || blocked) return;
    if (!file) {
      setErrors((current) => ({ ...current, file: 'Vui lòng chọn ảnh minh chứng.' }));
      fileRef.current?.focus();
      return;
    }
    try {
      validateViolationUpload({ file, note });
      setErrors({});
      void onSubmit({ file, note });
    } catch (error) {
      if (!(error instanceof ViolationApiError)) return;
      const field = error.field ?? 'file';
      setErrors({ [field]: error.message });
      (field === 'note' ? noteRef : fileRef).current?.focus();
    }
  }
  return <form className="violation-upload-form" aria-labelledby={id + '-title'} onSubmit={submit}
    onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); } }} noValidate>
    <h3 id={id + '-title'}>Nộp ảnh minh chứng khắc phục</h3>
    <p className="violation-upload-hint">Ảnh được gửi để cán bộ kiểm tra, nghiệm thu việc khắc phục.</p>
    <fieldset disabled={pending}>
      <label htmlFor={id + '-file'}>Ảnh minh chứng <span aria-hidden="true">*</span></label>
      <input ref={fileRef} id={id + '-file'} type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        aria-required="true" aria-invalid={!!errors.file} aria-describedby={id + '-file-hint' + (errors.file ? ' ' + id + '-file-error' : '')}
        onChange={(event) => chooseFile(event.target.files?.[0] ?? null)} />
      <p id={id + '-file-hint'} className="violation-upload-hint">Một ảnh JPG hoặc PNG, tối đa 10 MB.</p>
      {errors.file && <p id={id + '-file-error'} className="violation-upload-error" role="alert">{errors.file}</p>}
      {file && <div className="violation-upload-selection">
        {preview && <img src={preview} alt="Xem trước ảnh minh chứng đã chọn" />}
        <div><strong>{file.name}</strong><p>{fileSize(file.size)}</p>
          <button type="button" className="violation-link" onClick={() => { setFile(null); if (fileRef.current) { fileRef.current.value = ''; fileRef.current.focus(); } }}>Bỏ chọn ảnh</button>
        </div>
      </div>}
      <label htmlFor={id + '-note'}>Ghi chú <span className="violation-upload-optional">(không bắt buộc)</span></label>
      <textarea ref={noteRef} id={id + '-note'} rows={3} value={note} aria-invalid={!!errors.note}
        aria-describedby={id + '-note-hint' + (errors.note ? ' ' + id + '-note-error' : '')}
        onChange={(event) => { setNote(event.target.value); if (errors.note) setErrors((current) => ({ ...current, note: undefined })); }} />
      <p id={id + '-note-hint'} className="violation-upload-hint">{new Intl.NumberFormat('vi-VN').format(Array.from(note).length)} / {new Intl.NumberFormat('vi-VN').format(VIOLATION_NOTE_MAX_LENGTH)} ký tự</p>
      {errors.note && <p id={id + '-note-error'} className="violation-upload-error" role="alert">{errors.note}</p>}
    </fieldset>
    <div className="violation-upload-actions">
      <button type="submit" className="violation-button violation-upload-submit" disabled={pending || blocked}>{pending ? 'Đang gửi…' : 'Gửi minh chứng'}</button>
      <button type="button" className="violation-button" onClick={onClose}>Hủy</button>
    </div>
    {pending && <p className="violation-upload-hint">Nếu đóng lúc này, ảnh có thể đã được lưu. Hãy tải lại chi tiết để kiểm tra trước khi gửi lại.</p>}
  </form>;
}
