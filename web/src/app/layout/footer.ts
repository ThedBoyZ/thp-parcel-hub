import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-footer',
  imports: [RouterLink],
  template: `
    <footer>
      <div class="container cols">
        <div>
          <h3>เกี่ยวกับโปรเจกต์</h3>
          <p>ระบบตัวอย่างสำหรับให้บริการข้อมูลพัสดุ<br>SQL Server · ASP.NET Core · Angular · Python ML</p>
        </div>
        <div>
          <h3>รายการที่ใช้ประจำ</h3>
          <ul>
            <li><a routerLink="/">ติดตามพัสดุ</a></li>
            <li><a routerLink="/dashboard">Dashboard</a></li>
            <li><a routerLink="/data-catalog">Data Catalog</a></li>
          </ul>
        </div>
        <div class="right">
          <h3>สำหรับนักพัฒนา</h3>
          <ul>
            <li><a routerLink="/developers">คู่มือ API</a></li>
            <li><a href="/swagger">Swagger UI</a></li>
          </ul>
        </div>
      </div>
      <p class="container disclaimer">
        © 2026 Demo · โปรเจกต์ส่วนตัวเพื่อประกอบการสัมภาษณ์งาน · ข้อมูลจำลองเพื่อการนำเสนอ | Simulated data
      </p>
    </footer>
  `,
  styles: `
    footer { background: var(--bg-soft); margin-top: 56px; padding-top: 36px; }
    .cols { display: grid; grid-template-columns: 1.3fr 1fr auto; gap: 24px; }
    .right { text-align: right; }
    h3 { font-size: 15px; color: var(--navy); margin-bottom: 8px; }
    p, ul { margin: 0; font-size: 14px; color: var(--muted); }
    ul { list-style: none; padding: 0; display: grid; gap: 4px; }
    a { color: var(--muted); text-decoration: none; }
    a:hover { color: var(--red); }
    .disclaimer { text-align: center; color: var(--red); font-size: 13px; padding-top: 28px; padding-bottom: 20px; }
    @media (max-width: 640px) { .cols { grid-template-columns: 1fr 1fr; } .right { text-align: left; } }
  `,
})
export class Footer {}
