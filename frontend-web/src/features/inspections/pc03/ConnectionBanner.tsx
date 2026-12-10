type Props = {
  online: boolean;
  networkFailed: boolean;
  usingCache: boolean;
  pending: boolean;
  onSync?: () => void;
  busy?: boolean;
};

export function ConnectionBanner({ online, networkFailed, usingCache, pending, onSync, busy }: Props) {
  const offline = !online || networkFailed;
  if (!offline && !pending) return null;

  const colors = offline ? 'border-amber-500 bg-amber-100 text-amber-950' : 'border-blue-400 bg-blue-50 text-blue-950';
  return <div role="status" aria-live="polite" className={'sticky top-0 z-40 rounded-lg border-l-4 px-4 py-3 text-sm shadow-md sm:text-base ' + colors}>
    {offline ? <>
      <p className="font-bold">Mất kết nối mạng. Bạn vẫn có thể nhập; thay đổi được tự lưu trên thiết bị và chưa gửi lên máy chủ.</p>
      {usingCache && <p className="mt-1">Đang hiển thị bản lưu trên thiết bị, có thể cũ hơn dữ liệu trên máy chủ.</p>}
    </> : <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="font-semibold">Đã có mạng trở lại. Thay đổi trên thiết bị chưa được đồng bộ.</p>
      {onSync && <button type="button" onClick={onSync} disabled={busy}
        className="rounded-lg bg-blue-800 px-4 py-2 font-semibold text-white hover:bg-blue-900 focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-50">
        Đồng bộ ngay
      </button>}
    </div>}
  </div>;
}
