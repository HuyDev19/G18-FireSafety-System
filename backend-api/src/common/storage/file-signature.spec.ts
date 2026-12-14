import { detectFileType } from './file-signature';

function hexBuffer(hex: string): Buffer {
  return Buffer.from(hex, 'hex');
}

describe('detectFileType', () => {
  it('nhan dien JPEG bang magic bytes FF D8 FF', () => {
    const result = detectFileType(hexBuffer('FFD8FF00'));
    expect(result).toEqual({ mimeType: 'image/jpeg', extension: 'jpg' });
  });

  it('nhan dien PNG bang magic bytes 89 50 4E 47 0D 0A 1A 0A', () => {
    const result = detectFileType(hexBuffer('89504E470D0A1A0A00'));
    expect(result).toEqual({ mimeType: 'image/png', extension: 'png' });
  });

  it('nhan dien PDF bang magic bytes 25 50 44 46', () => {
    const result = detectFileType(hexBuffer('2550444600'));
    expect(result).toEqual({ mimeType: 'application/pdf', extension: 'pdf' });
  });

  it('tra ve null voi buffer le loai khong ho tro', () => {
    expect(detectFileType(hexBuffer('00000000'))).toBeNull();
    expect(detectFileType(hexBuffer('FFD8FF'))).not.toBeNull();
    expect(detectFileType(hexBuffer('89504E47'))).toBeNull();
    expect(detectFileType(hexBuffer('25504446'))).not.toBeNull();
  });

  it('tra ve null voi buffer rong', () => {
    expect(detectFileType(Buffer.alloc(0))).toBeNull();
  });

  it('tra ve null voi buffer qua ngan', () => {
    expect(detectFileType(Buffer.from([0xff]))).toBeNull();
    expect(detectFileType(Buffer.from([0x89, 0x50]))).toBeNull();
    expect(detectFileType(Buffer.from([0x25, 0x50, 0x44]))).toBeNull();
  });
});
