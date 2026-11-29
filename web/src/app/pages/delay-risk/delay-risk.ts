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
  distance: 'ระยะทางขนส่ง',
  weight: 'น้ำหนักเกิน 5 กก.',
  accept_time: 'ช่วงเวลารับฝาก (หลัง 15:00)',
  peak_season: 'ช่วงพีค ต.ค. – พ.ย.',
  service: 'ประเภทบริการ',
  origin_branch: 'สาขาต้นทาง',
};

// ข้อเสนอแนะตามปัจจัยหลัก (ใช้ปัจจัยที่มีผลมากที่สุดของชิ้นนั้น)
const FACTOR_ACTION: Record<string, string> = {
  distance: 'เส้นทางไกล ตรวจจุดเปลี่ยนถ่ายที่ศูนย์คัดแยกปลายทางว่าไม่ค้าง',
  weight: 'พัสดุหนัก ตรวจว่าจัดขึ้นรถขนส่งรอบที่รองรับน้ำหนักแล้ว',
  accept_time: 'รับฝากช่วงเย็น เสี่ยงตกรอบรถ ตรวจว่าขึ้นรถรอบถัดไปแล้ว',
  peak_season: 'ช่วงพีค ปริมาณงานสูง เฝ้าระวังที่ศูนย์คัดแยก',
  service: 'บริการนี้มีอัตราล่าช้าสูงกว่าเฉลี่ย ติดตามใกล้ชิด',
  origin_branch: 'สาขาต้นทางมีประวัติส่งล่าช้า ประสานสาขาให้เร่งส่งต่อ',
};

const RISK_LABEL: Record<RiskLevel, string> = { High: 'สูง', Medium: 'ปานกลาง', Low: 'ต่ำ' };
const RISK_CSS: Record<RiskLevel, string> = { High: 'badge-high', Medium: 'badge-med', Low: 'badge-low' };
const PAGE_SIZE = 15;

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

  protected readonly filter = signal<RiskLevel | null>(null);
  protected readonly rows = signal<ParcelPrediction[]>([]);
  protected readonly page = signal(1);
  protected readonly summary = signal<PredictionSummary | null>(null);
  protected readonly metrics = signal<ModelMetrics | null>(null);
  protected readonly selected = signal<ParcelPrediction | null>(null);
  protected readonly loading = signal(false);
  protected readonly running = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected lookup = '';

  // ---- แบ่งหน้าฝั่งเว็บ (โหลดผลรอบล่าสุดครั้งเดียว แล้วแบ่งหน้าในเบราว์เซอร์) ----
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.rows().length / PAGE_SIZE)));
  protected readonly pageRows = computed(() => {
    const start = (this.page() - 1) * PAGE_SIZE;
    return this.rows().slice(start, start + PAGE_SIZE);
  });
  protected readonly range = computed(() => {
    const total = this.rows().length;
    const from = total ? (this.page() - 1) * PAGE_SIZE + 1 : 0;
    return { from, to: Math.min(total, this.page() * PAGE_SIZE), total };
  });
  // ปุ่มเลขหน้า: หน้าแรก · รอบหน้าปัจจุบัน · หน้าสุดท้าย (null = …)
  protected readonly pages = computed(() => {
    const n = this.pageCount(), cur = this.page();
    const set = new Set([1, n, cur - 1, cur, cur + 1].filter(p => p >= 1 && p <= n));
    const sorted = [...set].sort((a, b) => a - b);
    const out: (number | null)[] = [];
    sorted.forEach((p, i) => {
      if (i && p - sorted[i - 1] > 1) out.push(null);
      out.push(p);
    });
    return out;
  });

  protected readonly chosenScores = computed(() => {
    const m = this.metrics();
    return m ? m.models[m.chosenModel] : null;
  });
  protected readonly modelNames = computed(() => Object.keys(this.metrics()?.models ?? {}));

  protected readonly advice = computed(() => {
    const p = this.selected();
    if (!p) return '';
    if (p.riskLevel === 'Low') return 'ความเสี่ยงต่ำ ติดตามตามรอบปกติ ไม่ต้องดำเนินการเพิ่ม';
    const top = p.factors[0]?.factor;
    const base = p.riskLevel === 'High'
      ? 'ติดตามที่ศูนย์คัดแยกถัดไป และแจ้งผู้รับล่วงหน้าหากเกินกำหนด'
      : 'เฝ้าระวัง ตรวจสถานะอีกครั้งก่อนถึงกำหนด 1 วัน';
    return top && FACTOR_ACTION[top] ? `${base} · ${FACTOR_ACTION[top]}` : base;
  });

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

  protected goTo(p: number): void {
    this.page.set(Math.min(this.pageCount(), Math.max(1, p)));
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
    const index = this.rows().findIndex(r => r.trackingNo === no);
    if (index >= 0) {
      this.goTo(Math.floor(index / PAGE_SIZE) + 1);
      this.selected.set(this.rows()[index]);
      return;
    }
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
    this.api.predictions(this.filter(), 5000).subscribe({
      next: rows => {
        this.rows.set(rows);
        this.page.set(1);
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
