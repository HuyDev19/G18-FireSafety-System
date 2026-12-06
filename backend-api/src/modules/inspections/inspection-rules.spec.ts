import {
  calculateInspectionScore,
  deriveViolationSeverity,
  buildInspectionHash,
  InspectionItemInput,
  CriteriaInput,
} from './inspection-rules';

describe('inspection-rules', () => {
  const criteriaMap: Map<string, CriteriaInput> = new Map([
    ['c1', { id: 'c1', weight: 10, isMandatory: true }],
    ['c2', { id: 'c2', weight: 20, isMandatory: false }],
    ['c3', { id: 'c3', weight: 30, isMandatory: true }],
  ]);

  it('tính score/result với PASS/FAIL/NA', () => {
    const items: InspectionItemInput[] = [
      { criteriaId: 'c1', result: 'PASS' },
      { criteriaId: 'c2', result: 'FAIL' },
      { criteriaId: 'c3', result: 'NA' },
    ];
    const r = calculateInspectionScore(items, criteriaMap );
    expect(r.appliedWeightTotal).toBe(30);
    expect(r.passWeightTotal).toBe(10);
    expect(r.failWeightTotal).toBe(20);
    expect(r.mandatoryFailCount).toBe(0);
    expect(r.score).toBe(33.3);
    expect(r.result).toBe('CONDITIONAL');
  });

  it('bỏ qua item NA', () => {
    const items: InspectionItemInput[] = [
      { criteriaId: 'c1', result: 'PASS' },
      { criteriaId: 'c2', result: 'NA' },
      { criteriaId: 'c3', result: 'PASS' },
    ];
    const r = calculateInspectionScore(items, criteriaMap );
    expect(r.appliedWeightTotal).toBe(40);
    expect(r.score).toBe(100);
    expect(r.result).toBe('PASSED');
  });

  it('tiêu chí mandatory FAIL -> FAILED', () => {
    const items: InspectionItemInput[] = [
      { criteriaId: 'c1', result: 'FAIL' },
      { criteriaId: 'c2', result: 'PASS' },
    ];
    const r = calculateInspectionScore(items, criteriaMap );
    expect(r.result).toBe('FAILED');
    expect(r.mandatoryFailCount).toBe(1);
  });

  it('chỉ non-mandatory FAIL -> CONDITIONAL', () => {
    const items: InspectionItemInput[] = [
      { criteriaId: 'c1', result: 'PASS' },
      { criteriaId: 'c2', result: 'FAIL' },
      { criteriaId: 'c3', result: 'PASS' },
    ];
    const r = calculateInspectionScore(items, criteriaMap );
    expect(r.result).toBe('CONDITIONAL');
    expect(r.mandatoryFailCount).toBe(0);
  });

  it('tổng weight áp dụng = 0 -> score 100', () => {
    const items: InspectionItemInput[] = [
      { criteriaId: 'c1', result: 'NA' },
      { criteriaId: 'c2', result: 'NA' },
    ];
    const r = calculateInspectionScore(items, criteriaMap );
    expect(r.appliedWeightTotal).toBe(0);
    expect(r.score).toBe(100);
    expect(r.result).toBe('PASSED');
  });

  it('severity: mandatory -> MAJOR, không bắt buộc -> MINOR', () => {
    expect(deriveViolationSeverity(true)).toBe('MAJOR');
    expect(deriveViolationSeverity(false)).toBe('MINOR');
  });

  it('pdfHash ổn định, note thay đổi hash, thứ tự items không ảnh hưởng', () => {
    const base = {
      id: 'ins-1',
      approvedAt: '2026-12-10T10:00:00.000Z',
      facilityId: 'fac-1',
      scheduleId: 'sch-1',
      conclusion: 'Đáp ứng',
      items: [
        { criteriaId: 'c1', result: 'PASS', note: null },
        { criteriaId: 'c2', result: 'FAIL', note: 'x' },
      ],
    };
    const h1 = buildInspectionHash(base);
    const h2 = buildInspectionHash(base);
    expect(h1).toBe(h2);
    expect(h1.length).toBe(64);

    const diffNote = {
      ...base,
      items: [
        { criteriaId: 'c1', result: 'PASS', note: null },
        { criteriaId: 'c2', result: 'FAIL', note: 'y' },
      ],
    };
    expect(buildInspectionHash(diffNote)).not.toBe(h1);

    const reordered = {
      ...base,
      items: [
        { criteriaId: 'c2', result: 'FAIL', note: 'x' },
        { criteriaId: 'c1', result: 'PASS', note: null },
      ],
    };
    expect(buildInspectionHash(reordered)).toBe(h1);
  });
});
