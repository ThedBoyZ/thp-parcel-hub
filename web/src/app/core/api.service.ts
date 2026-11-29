import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ApiLogEntry, ApiLogSummary, BranchDelay, ModelMetrics, MonthlySummary, ParcelEvent, ParcelPrediction, ParcelSearchResult,
  PredictionRunResult, PredictionSummary, RiskLevel, StatsOverview, StatusCount,
} from './models';

// เรียก API ผ่าน path สัมพัทธ์ /api/v1 — Dev ใช้ proxy.conf.json, Production อยู่เว็บเดียวกับ API
const BASE = '/api/v1';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  searchParcels(numbers: string[]): Observable<ParcelSearchResult> {
    const params = new HttpParams().set('numbers', numbers.join(','));
    return this.http.get<ParcelSearchResult>(`${BASE}/parcels`, { params });
  }

  parcelEvents(trackingNo: string): Observable<ParcelEvent[]> {
    return this.http.get<ParcelEvent[]>(`${BASE}/parcels/${encodeURIComponent(trackingNo)}/events`);
  }

  monthlySummary(from: string, to: string): Observable<MonthlySummary[]> {
    return this.http.get<MonthlySummary[]>(`${BASE}/stats/summary`, { params: { from, to } });
  }

  statusSummary(from: string, to: string): Observable<StatusCount[]> {
    return this.http.get<StatusCount[]>(`${BASE}/stats/status`, { params: { from, to } });
  }

  branchDelays(from: string, to: string, top = 5): Observable<BranchDelay[]> {
    return this.http.get<BranchDelay[]>(`${BASE}/branches/delays`, { params: { from, to, top } });
  }

  predictions(risk: RiskLevel | null, top = 300): Observable<ParcelPrediction[]> {
    const params: Record<string, string | number> = { top };
    if (risk) params['risk'] = risk;
    return this.http.get<ParcelPrediction[]>(`${BASE}/predictions`, { params });
  }

  predictionSummary(): Observable<PredictionSummary> {
    return this.http.get<PredictionSummary>(`${BASE}/predictions/summary`);
  }

  prediction(trackingNo: string): Observable<ParcelPrediction> {
    return this.http.get<ParcelPrediction>(`${BASE}/predictions/${encodeURIComponent(trackingNo)}`);
  }

  modelMetrics(): Observable<ModelMetrics> {
    return this.http.get<ModelMetrics>(`${BASE}/predictions/model`);
  }

  runPredictions(): Observable<PredictionRunResult> {
    return this.http.post<PredictionRunResult>(`${BASE}/predictions/run`, {});
  }

  apiLogs(top = 100, errorsOnly = false): Observable<ApiLogEntry[]> {
    return this.http.get<ApiLogEntry[]>(`${BASE}/logs`, { params: { top, errorsOnly } });
  }

  apiLogSummary(hours = 24): Observable<ApiLogSummary[]> {
    return this.http.get<ApiLogSummary[]>(`${BASE}/logs/summary`, { params: { hours } });
  }

  overview(): Observable<StatsOverview> {
    return this.http.get<StatsOverview>(`${BASE}/stats/overview`);
  }
}
