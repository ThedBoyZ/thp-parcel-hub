import { DatePipe, DecimalPipe, PercentPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { ModelMetrics, ParcelPrediction, PredictionSummary, RiskLevel } from '../../core/models';
import { errorMessage, statusLabel } from '../../core/status';

// ชื่อปัจจัยจาก predict.py → ข้อความภาษาไทย
const FACTOR_LABEL: Record<string, string> = {
  distance: 'ระยะทางไกล',
  weight: 'น้ำหนักเกิน 5 กก.',
  accept_time: 'รับฝากหลัง 15:00 น.',
  peak_season: 'ช่วงพีค ต.ค. – พ.ย.',
  service: 'ประเภทบริการ',
  origin_branch: 'สาขาต้นทาง',
};

const RISK_LABEL: Record<RiskLevel, string> = { High: 'สูง', Medium: 'ปานกลาง', Low: 'ต่ำ' };
const RISK_CSS: Record<RiskLevel, string> = { High: 'badge-high', Medium: 'badge-med', Low: 'badge-low' };

@Component({
  selector: 'app-delay-risk',
  imports: [FormsModule, RouterLink, DatePipe, DecimalPipe, PercentPipe],
  templateUrl: './delay-risk.html',
  styleUrl: './delay-risk.css',
})
export class DelayRisk {
  private readonly api = inject(ApiService);
  protected readonly auth = inject(AuthService);

  protected readonly riskLabel = RISK_LABEL;
  protected readonly riskCss = RISK_CSS;
  protected readonly statusLabel = statusLabel;
  protected readonly levels: (RiskLevel | null)[] = [null, 'High', 'Medium', 'Low'];

  protected readonly filter = signal<RiskLevel | null>('High');
  protected readonly rows = signal<ParcelPrediction[]>([]);
  protected readonly summary = signal<PredictionSummary | null>(null);
  protected readonly metrics = signal<ModelMetrics | null>(null);
  protected readonly selected = signal<ParcelPrediction | null>(null);
  protected readonly loading = signal(false);
  protected readonly running = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected lookup = '';

  protected readonly chosenScores = computed(() => {
    const m = this.metrics();
    return m ? m.models[m.chosenModel] : null;
  });

  protected readonly modelNames = computed(() => Object.keys(this.metrics()?.models ?? {}));

  constructor() {
    this.loadSummary();
    this.loadRows();
    this.api.modelMetrics().subscribe({ next: m => this.metrics.set(m), error: () => this.metrics.set(null) });
  }

  protected count(level: RiskLevel | null): number {
    const s = this.summary();
    if (!s) return 0;
    return level === null ? s.total : level === 'High' ? s.high : level === 'Medium' ? s.medium : s.low;
  }

  protected setFilter(level: RiskLevel | null): void {
    this.filter.set(level);
    this.loadRows();
  }

  protected select(p: ParcelPrediction): void {
    this.selected.set(p);
  }

  protected factorLabel(f: string): string {
    return FACTOR_LABEL[f] ?? f;
  }

  // ความยาวแถบปัจจัย เทียบกับปัจจัยที่มีผลมากที่สุดของชิ้นนั้น
  protected factorWidth(p: ParcelPrediction, weight: number): number {
    const max = Math.max(...p.factors.map(f => f.weight), 0.0001);
    return (weight / max) * 100;
  }

  protected findParcel(): void {
    const no = this.lookup.trim().toUpperCase();
    if (!no) return;
    this.error.set(null);
    this.api.prediction(no).subscribe({
      next: p => this.selected.set(p),
      error: err => this.error.set(errorMessage(err)),
    });
  }

  // สั่ง predict.py คำนวณรอบใหม่ (ผู้ดูแลข้อมูลขึ้นไป) แล้วโหลดผลใหม่
  protected recalculate(): void {
    this.running.set(true);
    this.error.set(null);
    this.notice.set(null);
    this.api.runPredictions().subscribe({
      next: r => {
        this.running.set(false);
        this.notice.set(`คำนวณรอบที่ ${r.runId} เสร็จ: ${r.total.toLocaleString()} ชิ้น · สูง ${r.high} · ปานกลาง ${r.medium} · ต่ำ ${r.low}`);
        this.loadSummary();
        this.loadRows();
      },
      error: err => {
        this.running.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  private loadSummary(): void {
    this.api.predictionSummary().subscribe({ next: s => this.summary.set(s) });
  }

  private loadRows(): void {
    this.loading.set(true);
    this.api.predictions(this.filter()).subscribe({
      next: rows => {
        this.rows.set(rows);
        this.loading.set(false);
        const current = this.selected();
        if (!current || !rows.some(r => r.trackingNo === current.trackingNo)) this.selected.set(rows[0] ?? null);
      },
      error: err => {
        this.error.set(errorMessage(err));
        this.loading.set(false);
      },
    });
  }
}
