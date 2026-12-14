import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  ImageUp,
  Loader2,
  QrCode,
  Search,
  ShieldX,
  StopCircle,
  X,
} from 'lucide-react';
import { verifyPublicPc03 } from './publicLookup.api';
import type { PublicPc03VerifyResult } from './publicLookup.types';
import {
  decodeQrFromImageFile,
  decodeQrFromVideoFrame,
  extractPdfHashFromQrText,
} from './publicQrDecoder';

const resultLabels: Record<string, string> = {
  PASSED: 'Đạt yêu cầu an toàn PCCC',
  CONDITIONAL: 'Đạt có điều kiện',
  FAILED: 'Không đạt (có tồn tại vi phạm)',
};

const dateTimeFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function formatApprovedAt(value: string | null): string {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Chưa cập nhật';
  return dateTimeFormat.format(new Date(value));
}

interface Props {
  initialHash: string;
  onHashChange: (hash: string) => void;
}

export function PublicPc03VerifyPanel({ initialHash, onHashChange }: Props) {
  const [input, setInput] = useState(initialHash);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [result, setResult] = useState<PublicPc03VerifyResult | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [imageDecoding, setImageDecoding] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
    setCameraLoading(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  useEffect(() => {
    setInput(initialHash);
    if (!initialHash.trim()) {
      setResult(null);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    verifyPublicPc03(initialHash, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setResult(res);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setResult(null);
          setError(err instanceof Error ? err.message : 'Không thể xác thực biên bản.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [initialHash]);

  async function startCamera() {
    setScanNotice(null);
    setError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setScanNotice(
        'Trình duyệt hiện tại không hỗ trợ mở camera. Bạn hãy dùng nút "Tải ảnh mã QR" hoặc dán mã trực tiếp.',
      );
      return;
    }

    setCameraLoading(true);
    setCameraOpen(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraLoading(false);

      scanTimerRef.current = window.setInterval(() => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas) return;
        const decoded = decodeQrFromVideoFrame(video, canvas);
        if (!decoded) return;

        const hash = extractPdfHashFromQrText(decoded);
        stopCamera();
        if (hash) {
          setScanNotice('Đã đọc thành công mã QR từ camera.');
          setInput(hash);
          onHashChange(hash);
        } else {
          setScanNotice(
            'Đã đọc được mã QR nhưng không chứa mã xác thực biên bản PC03 hợp lệ. Vui lòng kiểm tra lại đúng mã QR ở góc biên bản.',
          );
        }
      }, 180);
    } catch {
      stopCamera();
      setScanNotice(
        'Không thể truy cập camera (có thể trình duyệt chưa được cấp quyền). Bạn có thể dùng nút "Tải ảnh mã QR" để thay thế.',
      );
    }
  }

  async function handleImageSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    stopCamera();
    setScanNotice(null);
    setError(null);
    setImageDecoding(true);

    try {
      const decoded = await decodeQrFromImageFile(file);
      if (!decoded) {
        setScanNotice(
          'Không tìm thấy mã QR rõ nét trong ảnh vừa tải lên. Hãy chụp gần, rõ nét vùng mã QR ở góc biên bản PC03 rồi thử lại.',
        );
        return;
      }

      const hash = extractPdfHashFromQrText(decoded);
      if (!hash) {
        setScanNotice(
          'Ảnh có chứa mã QR nhưng không phải mã xác thực biên bản PC03 của hệ thống.',
        );
        return;
      }

      setScanNotice('Đã nhận diện mã QR từ ảnh và đang đối chiếu với hệ thống.');
      setInput(hash);
      onHashChange(hash);
    } catch (err: unknown) {
      setScanNotice(err instanceof Error ? err.message : 'Không thể đọc ảnh mã QR.');
    } finally {
      setImageDecoding(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setScanNotice(null);
    const trimmed = input.trim();
    const extracted = extractPdfHashFromQrText(trimmed);
    onHashChange(extracted ?? trimmed);
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#dbe3ef] bg-white p-5 space-y-5">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-[#0d3b6e]/10 p-2.5 text-[#0d3b6e] shrink-0">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0d3b6e]">
              Xác thực tính toàn vẹn Biên bản kiểm tra (Mẫu PC03)
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Quét trực tiếp mã QR in ở góc bản cứng/PDF biên bản PC03 bằng camera hoặc tải ảnh chụp
              mã QR lên để đối chiếu ngay với bản đã được cơ quan PCCC phê duyệt.
            </p>
          </div>
        </div>

        {/* Primary QR Actions: Camera Scan + Image Upload */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => (cameraOpen ? stopCamera() : void startCamera())}
            className={`flex items-center justify-center gap-2.5 rounded-xl border px-4 py-3.5 text-sm font-semibold transition ${
              cameraOpen
                ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                : 'border-[#0d3b6e] bg-[#0d3b6e] text-white hover:bg-[#0a2f58]'
            }`}
          >
            {cameraOpen ? (
              <>
                <StopCircle className="h-5 w-5" />
                <span>Tắt camera quét QR</span>
              </>
            ) : (
              <>
                <Camera className="h-5 w-5" />
                <span>Quét mã QR bằng Camera</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={imageDecoding}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-2.5 rounded-xl border border-[#cbd5e1] bg-white px-4 py-3.5 text-sm font-semibold text-[#0d3b6e] hover:border-[#93b4d6] hover:bg-[#eff6ff] disabled:opacity-60"
          >
            {imageDecoding ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <ImageUp className="h-5 w-5" />
            )}
            <span>{imageDecoding ? 'Đang đọc mã QR từ ảnh…' : 'Tải ảnh chụp mã QR'}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(event) => void handleImageSelected(event)}
            className="hidden"
            aria-label="Chọn ảnh chứa mã QR biên bản PC03"
          />
        </div>

        {/* Live Camera Viewfinder */}
        {cameraOpen && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
            <div className="relative mx-auto max-w-md aspect-[4/3] flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <div className="h-48 w-48 rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]" />
              </div>
              {cameraLoading && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 text-xs font-medium text-white gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang mở camera…</span>
                </div>
              )}
            </div>
            <p className="bg-slate-900 px-4 py-2 text-center text-xs text-slate-300">
              Đưa mã QR ở góc biên bản PC03 vào giữa khung màu xanh — hệ thống sẽ tự động nhận diện.
            </p>
          </div>
        )}

        {scanNotice && (
          <div
            role="status"
            className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-blue-900"
          >
            {scanNotice}
          </div>
        )}

        {/* Secondary collapsible fallback: Manual hash input for digital PDF */}
        <div className="border-t border-slate-100 pt-3">
          <button
            type="button"
            aria-expanded={manualOpen}
            onClick={() => setManualOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#0d3b6e]"
          >
            <span>Nhập mã thủ công từ bản PDF điện tử</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${manualOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {manualOpen && (
            <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Dán mã xác thực hoặc đường dẫn từ file PDF điện tử..."
                  aria-label="Mã xác thực SHA-256 của biên bản PC03"
                  spellCheck={false}
                  autoComplete="off"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-9 font-mono text-xs text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
                {input && (
                  <button
                    type="button"
                    onClick={() => {
                      setInput('');
                      setScanNotice(null);
                      onHashChange('');
                    }}
                    aria-label="Xóa mã xác thực"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-[#0d3b6e] hover:border-[#93b4d6] hover:bg-[#eff6ff] disabled:cursor-not-allowed disabled:opacity-55 shrink-0"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
                <span>Kiểm tra mã</span>
              </button>
            </form>
          )}
        </div>
      </div>

      {loading && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-[#dbe3ef] bg-white px-5 py-4 text-sm text-slate-600"
        >
          <Loader2 className="h-4 w-4 animate-spin text-[#0d3b6e]" />
          <span>Đang đối chiếu mã xác thực biên bản với hệ thống…</span>
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {!loading && !error && result && result.state === 'valid' && (
        <section
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 space-y-4"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
            <div>
              <h3 className="text-base font-bold text-emerald-900">
                Biên bản PC03 hợp lệ và đã được phê duyệt
              </h3>
              <p className="mt-0.5 text-sm text-emerald-800">
                Nội dung biên bản khớp với chữ ký xác thực lưu trên hệ thống quản lý an toàn PCCC.
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-1 gap-3 rounded-xl border border-emerald-200/80 bg-white p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">Cơ sở được kiểm tra</dt>
              <dd className="mt-0.5 font-semibold text-[#0d3b6e]">{result.facilityName}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Mã cơ sở & Địa bàn</dt>
              <dd className="mt-0.5 font-medium text-slate-800">
                {result.facilityCode}
                {result.district ? ` · ${result.district}` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Kết quả kiểm tra</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {resultLabels[result.result] ?? result.result}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Thời điểm phê duyệt</dt>
              <dd className="mt-0.5 text-slate-800">{formatApprovedAt(result.approvedAt)}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-slate-500">Mã xác thực SHA-256</dt>
              <dd className="mt-0.5 break-all font-mono text-xs text-slate-700">{result.pdfHash}</dd>
            </div>
          </dl>
        </section>
      )}

      {!loading && !error && result && result.state === 'invalid' && (
        <section
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-5 space-y-2"
        >
          <div className="flex items-start gap-3">
            <ShieldX className="mt-0.5 h-6 w-6 shrink-0 text-rose-600" />
            <div>
              <h3 className="text-base font-bold text-rose-900">
                Không tìm thấy biên bản hợp lệ
              </h3>
              <p className="mt-1 text-sm text-rose-800">{result.message}</p>
              <p className="mt-2 break-all font-mono text-xs text-rose-700/90">{result.pdfHash}</p>
            </div>
          </div>
        </section>
      )}

      {!loading && !error && result && result.state === 'pending_api' && (
        <section
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 p-5 space-y-2"
        >
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <h3 className="text-sm font-bold text-amber-900">
                Mã SHA-256 hợp lệ (chờ kết nối API đối chiếu)
              </h3>
              <p className="mt-1 text-sm text-amber-800">{result.message}</p>
              <p className="mt-2 break-all font-mono text-xs text-amber-900/90">{result.pdfHash}</p>
            </div>
          </div>
        </section>
      )}

      {!loading && !error && result && result.state === 'malformed' && (
        <section
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{result.message}</p>
        </section>
      )}
    </div>
  );
}
