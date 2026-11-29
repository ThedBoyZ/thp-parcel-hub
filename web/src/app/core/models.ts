// รูปแบบข้อมูลจาก API (/api/v1) — ชื่อ field ตรงกับ JSON (camelCase)

export type ParcelStatus = 'ACCEPTED' | 'SORTING' | 'IN_TRANSIT' | 'ARRIVED' | 'DELIVERED';
export type Role = 'Staff' | 'DataSteward' | 'Admin';

export interface ParcelDetail {
  trackingNo: string;
  serviceType: string;
  currentStatus: ParcelStatus;
  weightGram: number;
  acceptedAt: string;
  expectedDeliveryAt: string;
  deliveredAt: string | null;
  isDelayed: boolean | null;
  originBranch: string;
  originProvince: string;
  destBranch: string;
  destProvince: string;
}

export interface ParcelEvent {
  eventAt: string;
  status: ParcelStatus;
  branchName: string;
  province: string;
  note: string | null;
}

export interface ParcelSearchResult {
  found: ParcelDetail[];
  notFound: string[];
}

export interface LoginResponse {
  token: string;
  expiresIn: number;
  role: Role;
  displayName: string;
}

export interface MonthlySummary {
  month: string;
  totalParcels: number;
  deliveredParcels: number;
  delayedParcels: number;
  onTimeRate: number | null;
  avgDeliveryDays: number | null;
}

export interface StatusCount {
  status: ParcelStatus;
  parcels: number;
  delayedParcels: number;
}

export interface BranchDelay {
  branchCode: string;
  branchName: string;
  province: string;
  deliveredParcels: number;
  delayedParcels: number;
  delayRate: number;
}

// ProblemDetails (RFC 9457) ที่ API ตอบเมื่อเกิด Error
export interface ProblemDetails {
  status?: number;
  title?: string;
  detail?: string;
  errors?: Record<string, string[]>;
}

export type RiskLevel = 'High' | 'Medium' | 'Low';

export interface RiskFactor {
  factor: string;
  weight: number;
}

export interface ParcelPrediction {
  trackingNo: string;
  serviceType: string;
  currentStatus: ParcelStatus;
  distanceKm: number;
  weightGram: number;
  acceptedAt: string;
  expectedDeliveryAt: string;
  originBranch: string;
  originProvince: string;
  destProvince: string;
  probability: number;
  riskLevel: RiskLevel;
  factors: RiskFactor[];
}

export interface PredictionSummary {
  runId: number | null;
  modelVersion: string | null;
  predictedAt: string | null;
  total: number;
  high: number;
  medium: number;
  low: number;
}

export interface PredictionRunResult {
  runId: number | null;
  modelVersion: string | null;
  total: number;
  high: number;
  medium: number;
  low: number;
}

export interface ModelScores {
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  rocAuc: number;
  confusionMatrix: { tn: number; fp: number; fn: number; tp: number };
}

export interface ModelMetrics {
  modelVersion: string;
  chosenModel: string;
  trainRows: number;
  testRows: number;
  delayRate: number;
  decisionThreshold: number;
  randomState: number;
  models: Record<string, ModelScores>;
  topWeights: { feature: string; weight: number }[];
}

export interface ApiLogEntry {
  id: string;
  timestamp: string;
  method: string;
  path: string;
  endpoint: string | null;
  statusCode: number;
  durationMs: number;
  username: string | null;
  role: Role | null;
  clientIp: string | null;
}

export interface ApiLogSummary {
  method: string;
  endpoint: string;
  requests: number;
  errors: number;
  avgMs: number;
}

export interface StatsOverview {
  months: MonthlySummary[];
  risk: PredictionSummary;
}
