import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { button, field } from '../Controls';
import { maxPhotoBytes, uploadPhotoGuide } from './remediationTypes';
import type { ReportPhoto } from './remediationTypes';

export function Thumbnail({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);

  return url ? (
    <img
      className="h-16 w-20 shrink-0 rounded bg-slate-100 object-cover"
      src={url}
      alt={`Xem trước ${file.name}`}
    />
  ) : null;
}

export function ReportPhotos({
  photos,
  maximum,
  disabled = false,
  update,
  reportError,
}: {
  photos: ReportPhoto[];
  maximum: number;
  disabled?: boolean;
  update: (items: ReportPhoto[]) => void;
  reportError: (text: string) => void;
}) {
  function add(files: File[]) {
    const accepted: ReportPhoto[] = [];
    const errors: string[] = [];
    for (const file of files) {
      if (!['image/png', 'image/jpeg'].includes(file.type)) {
        errors.push(`${file.name} phải là ảnh JPG hoặc PNG.`);
      } else if (!file.size || file.size > maxPhotoBytes) {
        errors.push(`${file.name} phải lớn hơn 0 byte và tối đa 10 MB.`);
      } else if (photos.length + accepted.length >= maximum) {
        errors.push('Đã đạt giới hạn ảnh cho hồ sơ này.');
      } else {
        accepted.push({
          key: Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join(''),
          file,
          caption: '',
          state: 'ready',
        });
      }
    }
    update([...photos, ...accepted]);
    reportError([...new Set(errors)].join(' '));
  }

  return (
    <section className="space-y-3 text-sm">
      <p className="flex items-start gap-1.5 text-xs text-slate-600 sm:text-sm">
        <Info aria-hidden="true" size={15} className="mt-0.5 shrink-0 text-slate-500" />
        <span>{uploadPhotoGuide}</span>
      </p>
      <p className="text-slate-700">Chọn tối thiểu 1 ảnh định dạng JPG hoặc PNG, dung lượng tối đa 10 MB mỗi ảnh.</p>
      <label className="block font-medium text-slate-800">
        Chọn hoặc chụp ảnh minh chứng
        <input
          className={field}
          type="file"
          multiple
          disabled={disabled || photos.length >= maximum}
          accept="image/jpeg,image/png"
          onChange={(e) => {
            add(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
      </label>
      <p className="text-xs text-slate-600">Đã chọn {photos.length}/{maximum} ảnh</p>
      {photos.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {photos.map((photo) => (
            <li key={photo.key} className="min-w-0 space-y-2 rounded-md border border-slate-200 bg-slate-50/50 p-3">
              <div className="flex items-center gap-2">
                <Thumbnail file={photo.file} />
                <span className="min-w-0 flex-1 truncate font-medium text-slate-800" title={photo.file.name}>
                  {photo.file.name}
                </span>
                <button
                  type="button"
                  disabled={disabled}
                  className={button}
                  aria-label={`Xóa ảnh ${photo.file.name}`}
                  onClick={() => {
                    update(photos.filter(p => p.key !== photo.key));
                    reportError('');
                  }}
                >
                  Xóa
                </button>
              </div>
              <label className="block text-xs font-medium text-slate-700">
                Chú thích ngắn (tối đa 100 ký tự)
                <input
                  className={field}
                  maxLength={100}
                  disabled={disabled}
                  value={photo.caption}
                  placeholder="Ví dụ: Ảnh bình chữa cháy đã nạp sạc"
                  onChange={(e) => {
                    update(photos.map(p => (p.key === photo.key ? { ...p, caption: e.target.value } : p)));
                    reportError('');
                  }}
                />
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
