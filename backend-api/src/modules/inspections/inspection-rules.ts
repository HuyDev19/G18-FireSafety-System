/**
 * Quy tắc tính điểm và kết quả biên bản kiểm tra PCCC (FR-06, FR-07).
 * - Chỉ tính item có result PASS hoặc FAIL (bỏ NA).
 * - score = round(1 chữ số) của (Σweight(PASS) / tổng weight áp dụng) × 100.
 * - result: FAILED nếu ít nhất 1 FAIL ở tiêu chí isMandatory=true;
 *   CONDITIONAL nếu chỉ FAIL ở tiêu chí không bắt buộc; PASSED nếu không có FAIL.
 * - severity của Violation sinh ra: isMandatory=true -> MAJOR; khác -> MINOR.
 */
import { createHash } from 'crypto';

export const DEFAULT_REMEDIATION_DAYS = 7;
export const LEGAL_BASIS = 'Nghị định 106/2025/NĐ-CP';

export interface InspectionItemInput {
  criteriaId: string;
  result: 'PASS' | 'FAIL' | 'NA';
  note?: string | null;
}

export interface CriteriaInput {
  id: string;
  weight: number;
  isMandatory: boolean;
}

export interface ScoreResult {
  score: number;
  result: 'PASSED' | 'CONDITIONAL' | 'FAILED';
  appliedWeightTotal: number;
  passWeightTotal: number;
  failWeightTotal: number;
  mandatoryFailCount: number;
}

export function calculateInspectionScore(
  items: InspectionItemInput[],
  criteriaMap: Map<string, CriteriaInput>,
): ScoreResult {
  let appliedWeightTotal = 0;
  let passWeightTotal = 0;
  let failWeightTotal = 0;
  let mandatoryFailCount = 0;

  for (const item of items) {
    const criteria = criteriaMap.get(item.criteriaId);
    if (!criteria) continue;
    if (item.result === 'NA') continue;

    appliedWeightTotal += criteria.weight;

    if (item.result === 'PASS') {
      passWeightTotal += criteria.weight;
    } else if (item.result === 'FAIL') {
      failWeightTotal += criteria.weight;
      if (criteria.isMandatory) {
        mandatoryFailCount += 1;
      }
    }
  }

  let score = 100;
  if (appliedWeightTotal > 0) {
    score = Math.round((passWeightTotal / appliedWeightTotal) * 100 * 10) / 10;
  }

  let result: 'PASSED' | 'CONDITIONAL' | 'FAILED' = 'PASSED';
  if (mandatoryFailCount > 0) {
    result = 'FAILED';
  } else if (failWeightTotal > 0) {
    result = 'CONDITIONAL';
  }

  return {
    score,
    result,
    appliedWeightTotal,
    passWeightTotal,
    failWeightTotal,
    mandatoryFailCount,
  };
}

export function deriveViolationSeverity(isMandatory: boolean): 'MAJOR' | 'MINOR' {
  return isMandatory ? 'MAJOR' : 'MINOR';
}

export function buildInspectionHash(inputs: {
  id: string;
  approvedAt: string;
  facilityId: string;
  scheduleId: string;
  conclusion: string | null;
  items: Array<{ criteriaId: string; result: string; note: string | null }>;
}): string {
  const sortedItems = [...inputs.items].sort((a, b) =>
    a.criteriaId.localeCompare(b.criteriaId),
  );
  const payload = JSON.stringify({
    id: inputs.id,
    approvedAt: inputs.approvedAt,
    facilityId: inputs.facilityId,
    scheduleId: inputs.scheduleId,
    conclusion: inputs.conclusion,
    items: sortedItems,
  });
  return createHash('sha256').update(payload).digest('hex');
}
