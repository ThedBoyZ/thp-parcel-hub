import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { ROLE_LABEL } from '../../core/auth.service';
import { ApiLogEntry, ApiLogSummary } from '../../core/models';
import { errorMessage } from '../../core/status';

// บันทึกการเรียก API (MongoDB) — ผู้ดูแลระบบเท่านั้น
@Component({
  selector: 'app-api-logs',
  imports: [RouterLink, DatePipe, DecimalPipe],
  template: `
    <div class="container page">
      <div class="breadcrumb"><a routerLink="/">หน้าแรก</a> › API Logs</div>
      <div class="title-row">
        <div>
          <h1>บันทึกการเรียก API</h1>
          <p class="lead">เก็บใน MongoDB · ลบอัตโนมัติเมื่อครบ 30 วัน (TTL index) · IP ถูกปิดส่วนท้ายก่อนบันทึก</p>
        </div>
        <div class="actions">
          <label class="toggle"><input type="checkbox" [checked]="errorsOnly()" (change)="toggleErrors()"> เฉพาะ Error (4xx/5xx)</label>
          <button type="button" class="btn btn-outline" (click)="load()" [disabled]="loading()">รีเฟรช</button>
        </div>
      </div>

      @if (error(); as message) { <p class="alert alert-error" role="alert">{{ message }}</p> }

      <section class="block">
        <h2>สรุป 24 ชั่วโมงล่าสุด แยกตาม Endpoint</h2>
        <div class="table-wrap">
          <table class="data">
            <thead><tr><th>Method</th><th>Endpoint</th><th class="num">จำนวนครั้ง</th><th class="num">Error</th><th class="num">เวลาเฉลี่ย (ms)</th></tr></thead>
            <tbody>
              @for (s of summary(); track s.method + s.endpoint) {
                <tr>
                  <td><span class="method">{{ s.method }}</span></td>
                  <td class="mono">{{ s.endpoint }}</td>
                  <td class="num">{{ s.requests | number }}</td>
                  <td class="num" [class.bad]="s.errors > 0">{{ s.errors | number }}</td>
                  <td class="num">{{ s.avgMs | number: '1.1-1' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="muted">ยังไม่มีข้อมูล</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="block">
        <h2>คำขอล่าสุด {{ logs().length }} รายการ</h2>
        <div class="table-wrap">
          <table class="data">
            <thead><tr><th>เวลา</th><th>Method</th><th>Path</th><th class="num">Status</th><th class="num">ms</th><th>ผู้ใช้</th><th>IP</th></tr></thead>
            <tbody>
              @for (l of logs(); track l.id) {
                <tr>
                  <td class="mono small">{{ l.timestamp | date: 'd MMM HH:mm:ss' }}</td>
                  <td><span class="method">{{ l.method }}</span></td>
                  <td class="mono small">{{ l.path }}</td>
                  <td class="num"><span class="badge" [class]="statusCss(l.statusCode)">{{ l.statusCode }}</span></td>
                  <td class="num">{{ l.durationMs | number: '1.0-1' }}</td>
                  <td class="small">{{ l.username ?? '–' }} @if (l.role) { <span class="muted">({{ roleLabel[l.role] }})</span> }</td>
                  <td class="mono small muted">{{ l.clientIp ?? '–' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="muted">ยังไม่มีข้อมูล</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
  styles: `
    .title-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
    .actions { display: flex; align-items: center; gap: 12px; }
    .toggle { font-size: 14px; display: inline-flex; gap: 6px; align-items: center; cursor: pointer; }
    section { margin-bottom: 28px; }
    .block { padding-top: 20px; border-top: 1px solid var(--border); }
    h2 { font-size: 18px; }
    .method { font-family: var(--mono); font-size: 12px; font-weight: 600; color: var(--navy); }
    .small { font-size: 13px; }
    .bad { color: var(--risk-high); font-weight: 600; }
    .alert { margin-bottom: 16px; }
  `,
})
export class ApiLogs {
  private readonly api = inject(ApiService);
  protected readonly roleLabel = ROLE_LABEL;
  protected readonly logs = signal<ApiLogEntry[]>([]);
  protected readonly summary = signal<ApiLogSummary[]>([]);
  protected readonly errorsOnly = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected toggleErrors(): void {
    this.errorsOnly.update(v => !v);
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({ logs: this.api.apiLogs(100, this.errorsOnly()), summary: this.api.apiLogSummary(24) }).subscribe({
      next: r => {
        this.logs.set(r.logs);
        this.summary.set(r.summary);
        this.loading.set(false);
      },
      error: err => {
        this.error.set(errorMessage(err));
        this.loading.set(false);
      },
    });
  }

  protected statusCss(code: number): string {
    if (code >= 500) return 'badge-high';
    if (code >= 400) return 'badge-med';
    return 'badge-low';
  }
}
