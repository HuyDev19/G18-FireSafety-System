export interface DetectedFile {
  mimeType: string;
  extension: string;
}

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46];

function startsWith(buffer: Buffer, signature: readonly number[]): boolean {
  if (buffer.length < signature.length) {
    return false;
  }
  for (let i = 0; i < signature.length; i++) {
    if (buffer[i] !== signature[i]) {
      return false;
    }
  }
  return true;
}

export function detectFileType(buffer: Buffer): DetectedFile | null {
  if (!buffer || buffer.length === 0) {
    return null;
  }

  if (startsWith(buffer, JPEG_SIGNATURE)) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }

  if (startsWith(buffer, PNG_SIGNATURE)) {
    return { mimeType: 'image/png', extension: 'png' };
  }

  if (startsWith(buffer, PDF_SIGNATURE)) {
    return { mimeType: 'application/pdf', extension: 'pdf' };
  }

  return null;
}
