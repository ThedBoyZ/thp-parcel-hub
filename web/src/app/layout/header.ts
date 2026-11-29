import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService, ROLE_LABEL } from '../core/auth.service';
import { Role } from '../core/models';

interface NavTab {
  path: string;
  label: string;
  minRole?: Role;   // ไม่มี = ทุกคนเข้าได้
  hidden?: boolean; // ซ่อนแท็บจากผู้ที่ไม่มีสิทธิ์ (แทนการแสดงกุญแจ)
}

@Component({
  selector: 'app-header',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './header.html',
  styleUrl: './header.css',
})
export class Header {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly roleLabel = ROLE_LABEL;

  protected readonly tabs: NavTab[] = [
    { path: '/', label: 'ติดตามพัสดุ' },
    { path: '/dashboard', label: 'Dashboard', minRole: 'DataSteward' },
    { path: '/delay-risk', label: 'คาดการณ์ล่าช้า', minRole: 'Staff' },
    { path: '/data-catalog', label: 'Data Catalog' },
    { path: '/developers', label: 'สำหรับนักพัฒนา' },
    { path: '/admin/logs', label: 'API Logs', minRole: 'Admin', hidden: true },
  ];

  protected visible(tab: NavTab): boolean {
    return !tab.hidden || !this.locked(tab);
  }

  // แสดงกุญแจเมื่อแท็บนั้นต้องใช้สิทธิ์ที่ผู้ใช้ยังไม่มี
  protected locked(tab: NavTab): boolean {
    return !!tab.minRole && !this.auth.hasRole(tab.minRole);
  }

  // A− / A+ ปรับขนาดทั้งหน้า (จำค่าไว้ในเบราว์เซอร์นี้)
  private scale = readScale();

  constructor() {
    applyScale(this.scale);
  }

  protected zoom(step: number): void {
    this.scale = Math.min(1.3, Math.max(0.9, Math.round((this.scale + step * 0.1) * 10) / 10));
    applyScale(this.scale);
    try { localStorage.setItem('parcelhub.zoom', String(this.scale)); } catch { /* storage ปิดอยู่ */ }
  }

  protected logout(): void {
    this.auth.logout();
    this.router.navigateByUrl('/');
  }
}

function readScale(): number {
  try { return Number(localStorage.getItem('parcelhub.zoom')) || 1; } catch { return 1; }
}

function applyScale(scale: number): void {
  document.documentElement.style.setProperty('zoom', String(scale));
}
