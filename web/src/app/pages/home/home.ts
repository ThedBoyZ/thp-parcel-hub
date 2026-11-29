import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { ParcelDetail, ParcelEvent, StatsOverview } from '../../core/models';
import { STATUS_STEPS, errorMessage, sparkline, statusIndex, statusLabel, thaiMonth } from '../../core/status';

const MAX_NUMBERS = 10;

// เลขตัวอย่างครบ 5 สถานะ (สร้างไว้ใน data-generator)
const DEMO_NUMBERS = [
  { no: 'EX987654321TH', hint: 'รับฝาก' },
  { no: 'EX555000111TH', hint: 'คัดแยก' },
  { no: 'EX123456789TH', hint: 'ระหว่างขนส่ง' },
  { no: 'EX246813579TH', hint: 'ถึงปลายทาง' },
  { no: 'EX112233445TH', hint: 'นำจ่าย · ตรงเวลา' },
  { no: 'EX998877665TH', hint: 'นำจ่าย · ล่าช้า' },
];

// บริการที่มีในข้อมูล (ServiceType ใน 01_schema.sql)
const SERVICES = [
  'EMS ด่วนพิเศษในประเทศ', 'ลงทะเบียนในประเทศ (REG)', 'ส่งแบบประหยัด (ECO)', 'พัสดุขนาดใหญ่ (LOGIS)',
  'เก็บเงินปลายทาง (COD)', 'EMS World ระหว่างประเทศ', 'Courier Post ระหว่างประเทศ', 'พัสดุระหว่างประเทศ (INTL)',
];

interface Timeline {
  loading: boolean;
  events: ParcelEvent[];
  error?: string;
}

// กราฟแท่ง 6 เดือนล่าสุด (หน่วย viewBox)
const CW = 560, CH = 240, CP = { top: 12, right: 8, bottom: 28, left: 48 };

@Component({
  selector: 'app-home',
  imports: [FormsModule, RouterLink, DatePipe, DecimalPipe],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  private readonly api = inject(ApiService);

  protected readonly steps = STATUS_STEPS;
  protected readonly demoNumbers = DEMO_NUMBERS;
  protected readonly services = SERVICES;
  protected readonly statusLabel = statusLabel;
  protected readonly statusIndex = statusIndex;
  protected readonly CW = CW;
  protected readonly CH = CH;
  protected readonly CP = CP;

  protected query = '';
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly found = signal<ParcelDetail[]>([]);
  protected readonly notFound = signal<string[]>([]);
  protected readonly searched = signal(false);
  protected readonly timelines = signal<Record<string, Timeline>>({});
  protected readonly overview = signal<StatsOverview | null>(null);
  protected readonly hoverBar = signal<number | null>(null);

  // ---- ภาพรวม: รวมทุกเดือน ----
  protected readonly kpi = computed(() => {
    const months = this.overview()?.months ?? [];
    const total = months.reduce((s, m) => s + m.totalParcels, 0);
    const delivered = months.reduce((s, m) => s + m.deliveredParcels, 0);
    const delayed = months.reduce((s, m) => s + m.delayedParcels, 0);
    const days = months.reduce((s, m) => s + (m.avgDeliveryDays ?? 0) * m.deliveredParcels, 0);
    return {
      total, delayed,
      onTime: delivered ? (100 * (delivered - delayed)) / delivered : null,
      avgDays: delivered ? days / delivered : null,
      lastMonth: months.length ? thaiMonth(months[months.length - 1].month, true) : '',
      spark: {
        total: sparkline(months.map(m => m.totalParcels)),
        onTime: sparkline(months.map(m => m.onTimeRate ?? 0)),
        delayed: sparkline(months.map(m => m.delayedParcels)),
        days: sparkline(months.map(m => m.avgDeliveryDays ?? 0)),
      },
    };
  });

  protected readonly bars = computed(() => {
    const months = (this.overview()?.months ?? []).slice(-6);
    const max = Math.ceil(Math.max(1, ...months.map(m => m.totalParcels)) / 3000) * 3000;
    const plotW = CW - CP.left - CP.right, plotH = CH - CP.top - CP.bottom;
    const band = months.length ? plotW / months.length : 0;
    const w = Math.min(36, band * 0.45);
    return {
      ticks: [0, 1, 2, 3, 4].map(k => ({ v: (max / 4) * k, y: CP.top + plotH - (plotH * k) / 4 })),
      items: months.map((m, i) => {
        const h = (m.totalParcels / max) * plotH;
        return {
          m, h, w, x: CP.left + band * i + (band - w) / 2, y: CP.top + plotH - h,
          label: thaiMonth(m.month),
          delayRate: m.deliveredParcels ? (100 * m.delayedParcels) / m.deliveredParcels : 0,
        };
      }),
    };
  });

  // ---- วงแหวนสัดส่วนความเสี่ยง (ผลทำนายรอบล่าสุด) ----
  protected readonly donut = computed(() => {
    const r = this.overview()?.risk;
    if (!r || !r.total) return null;
    const C = 2 * Math.PI * 52;
    const parts = [
      { key: 'low', label: 'ต่ำ (Low)', value: r.low, color: '#16A34A' },
      { key: 'med', label: 'ปานกลาง (Medium)', value: r.medium, color: '#D97706' },
      { key: 'high', label: 'สูง (High)', value: r.high, color: '#DC2626' },
    ];
    let offset = 0;
    return {
      total: r.total,
      parts: parts.map(p => {
        const len = (p.value / r.total) * C;
        const seg = { ...p, pct: (100 * p.value) / r.total, dash: `${Math.max(0, len - 2)} ${C}`, offset: -offset };
        offset += len;
        return seg;
      }),
    };
  });

  constructor() {
    this.api.overview().subscribe({ next: o => this.overview.set(o), error: () => this.overview.set(null) });
  }

  // รับเลขคั่นด้วย comma / เว้นวรรค / ขึ้นบรรทัดใหม่ → ตัวพิมพ์ใหญ่ ไม่ซ้ำ
  private parse(text: string): string[] {
    return [...new Set(text.split(/[\s,]+/).map(s => s.trim().toUpperCase()).filter(Boolean))];
  }

  protected search(): void {
    const numbers = this.parse(this.query);
    if (numbers.length === 0) {
      this.error.set('กรุณากรอกหมายเลขพัสดุ');
      return;
    }
    if (numbers.length > MAX_NUMBERS) {
      this.error.set(`ค้นหาได้ครั้งละไม่เกิน ${MAX_NUMBERS} หมายเลข`);
      return;
    }

    this.loading.set(true);
    this.error.set(null);
    this.api.searchParcels(numbers).subscribe({
      next: res => {
        this.found.set(res.found);
        this.notFound.set(res.notFound);
        this.timelines.set({});
        this.searched.set(true);
        this.loading.set(false);
        if (res.found.length === 1) this.toggleTimeline(res.found[0].trackingNo);
        setTimeout(() => document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: err => {
        this.error.set(errorMessage(err));
        this.loading.set(false);
      },
    });
  }

  protected focusSearch(): void {
    const box = document.getElementById('tracking');
    box?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    box?.focus({ preventScroll: true });
  }

  protected useDemo(no: string): void {
    this.query = no;
    this.search();
  }

  protected useAllDemos(): void {
    this.query = DEMO_NUMBERS.map(d => d.no).join(', ');
    this.search();
  }

  // โหลดไทม์ไลน์เมื่อกดเปิดครั้งแรกเท่านั้น
  protected toggleTimeline(no: string): void {
    const current = this.timelines();
    if (current[no]) {
      const { [no]: _, ...rest } = current;
      this.timelines.set(rest);
      return;
    }

    this.timelines.update(t => ({ ...t, [no]: { loading: true, events: [] } }));
    this.api.parcelEvents(no).subscribe({
      next: events => this.timelines.update(t => ({ ...t, [no]: { loading: false, events } })),
      error: err => this.timelines.update(t => ({
        ...t, [no]: { loading: false, events: [], error: errorMessage(err) },
      })),
    });
  }

  protected deliveryBadge(p: ParcelDetail): { text: string; css: string } {
    if (p.isDelayed === true) return { text: 'นำจ่ายล่าช้า', css: 'badge-high' };
    if (p.isDelayed === false) return { text: 'นำจ่ายตรงเวลา', css: 'badge-low' };
    return { text: statusLabel(p.currentStatus), css: 'badge-neutral' };
  }
}
