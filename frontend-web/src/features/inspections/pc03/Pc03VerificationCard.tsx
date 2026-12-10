import { normalizePdfHash } from './verification';

export function Pc03VerificationCard({ value }: { value: string | null }) {
  const pdfHash = normalizePdfHash(value);
  const status = !pdfHash
    ? 'Mã SHA-256 không đúng định dạng.'
    : 'Mã SHA-256 từ bản in. Vui lòng đối chiếu với biên bản đã duyệt tại cơ quan kiểm tra.';

  return (
    <main className="mx-auto max-w-xl p-6 text-slate-900">
      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h1 className="text-xl font-semibold">Xác thực biên bản kiểm tra PC03</h1>
        <p role="status">{status}</p>
        {pdfHash && <p className="break-all font-mono text-sm">{pdfHash}</p>}
      </section>
    </main>
  );
}
