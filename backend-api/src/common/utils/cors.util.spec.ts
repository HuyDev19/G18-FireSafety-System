import { DEFAULT_CORS_ORIGINS, parseCorsOrigins } from './cors.util';

describe('parseCorsOrigins', () => {
  it('returns default localhost dev origins when CORS_ORIGINS is unset or blank', () => {
    expect(parseCorsOrigins(undefined)).toEqual(DEFAULT_CORS_ORIGINS);
    expect(parseCorsOrigins('')).toEqual(DEFAULT_CORS_ORIGINS);
    expect(parseCorsOrigins('   ,  ')).toEqual(DEFAULT_CORS_ORIGINS);
  });

  it('parses comma-separated origins, trims whitespace, deduplicates, and ignores wildcard', () => {
    expect(
      parseCorsOrigins(' https://pccc.gov.vn , https://admin.pccc.gov.vn, *, https://pccc.gov.vn '),
    ).toEqual(['https://pccc.gov.vn', 'https://admin.pccc.gov.vn']);
  });
});
