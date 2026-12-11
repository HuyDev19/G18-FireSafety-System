/** A floating control should dismiss when its anchor leaves its visible scrollport. */
export function isScheduleOverlayAnchorVisible(anchor: HTMLElement): boolean {
  const rect = anchor.getBoundingClientRect(), viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0, left = viewport?.offsetLeft ?? 0;
  const bottom = top + (viewport?.height ?? window.innerHeight);
  const right = left + Math.min(document.documentElement.clientWidth, viewport?.width ?? window.innerWidth);
  const clip = anchor.closest('.schedules-modal-body, .schedules-table-scroll')?.getBoundingClientRect();
  return rect.bottom > Math.max(top, clip?.top ?? top) && rect.top < Math.min(bottom, clip?.bottom ?? bottom)
    && rect.right > Math.max(left, clip?.left ?? left) && rect.left < Math.min(right, clip?.right ?? right);
}
