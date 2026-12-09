export const PDF_HASH_PARAM = 'pdfHash';

export function normalizePdfHash(value: string | null | undefined): string | null {
  const hash = value?.trim().toLowerCase();
  return hash && /^[0-9a-f]{64}$/.test(hash) ? hash : null;
}

export function getPc03VerificationUrl(pdfHash: string): string {
  const url = new URL('/tra-cuu', window.location.origin);
  url.searchParams.set(PDF_HASH_PARAM, pdfHash);
  return url.href;
}
