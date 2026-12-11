import type { RiskLevelCode } from '../../types/pccc.types';

export interface ExcelValidatedFacilityRow {
  row: number;
  code: string | null;
  name: string;
  facilityTypeId: string;
  facilityTypeCode: string;
  facilityTypeName: string;
  address: string;
  ward: string;
  district: string;
  province: string;
  areaM2: number;
  floors: number;
  builtYear: number | null;
  ownerName: string;
  ownerPhone: string;
  ownerEmail: string | null;
  latitude: number;
  longitude: number;
  predictedRiskScore: number;
  predictedRiskLevel: RiskLevelCode;
}

export interface ExcelRowError {
  row: number;
  field: string;
  message: string;
}

export interface FacilityImportPreview {
  dryRun: true;
  imported: false;
  totalRows: number;
  validCount: number;
  invalidCount: number;
  validRows: ExcelValidatedFacilityRow[];
  errors: ExcelRowError[];
}

export interface FacilityImportRecordSummary {
  id: string;
  code: string;
  name: string;
  riskScore: number;
  riskLevel: RiskLevelCode;
}

export interface FacilityImportCommitResult {
  dryRun: false;
  imported: true;
  totalRows: number;
  importedCount: number;
  errors: [];
  facilities: FacilityImportRecordSummary[];
}

export interface FacilityImportValidationSummary {
  totalRows: number;
  validCount: number;
  invalidCount: number;
}
