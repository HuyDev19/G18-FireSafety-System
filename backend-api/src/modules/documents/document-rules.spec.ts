import { computeDocumentExpiry } from './document-rules';

describe('computeDocumentExpiry', () => {
  const now = new Date('2026-12-15T00:00:00.000Z');

  it('returns NO_EXPIRY when expiresAt is null or undefined', () => {
    expect(computeDocumentExpiry(null, now)).toEqual({
      expiryStatus: 'NO_EXPIRY',
      daysUntilExpiry: null,
      isExpired: false,
      isExpiringSoon: false,
    });
  });

  it('returns EXPIRED when expiresAt is before now', () => {
    const res = computeDocumentExpiry(new Date('2026-12-10T00:00:00.000Z'), now);
    expect(res.expiryStatus).toBe('EXPIRED');
    expect(res.isExpired).toBe(true);
    expect(res.isExpiringSoon).toBe(false);
    expect(res.daysUntilExpiry).toBe(-5);
  });

  it('returns EXPIRING_SOON when expiresAt is within 30 days', () => {
    const res = computeDocumentExpiry(new Date('2027-01-14T00:00:00.000Z'), now);
    expect(res.expiryStatus).toBe('EXPIRING_SOON');
    expect(res.isExpired).toBe(false);
    expect(res.isExpiringSoon).toBe(true);
    expect(res.daysUntilExpiry).toBe(30);
  });

  it('returns VALID when expiresAt is more than 30 days away', () => {
    const res = computeDocumentExpiry(new Date('2027-03-01T00:00:00.000Z'), now);
    expect(res.expiryStatus).toBe('VALID');
    expect(res.isExpired).toBe(false);
    expect(res.isExpiringSoon).toBe(false);
    expect(res.daysUntilExpiry).toBeGreaterThan(30);
  });
});
