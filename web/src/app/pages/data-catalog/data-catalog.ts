import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

type Category = 'พัสดุ' | 'สถิติ' | 'โมเดล' | 'ระบบ';
type Status = 'พร้อมใช้งาน' | 'ทดลอง' | 'ไม่เปิดเผย';

interface Dataset {
  name: string;
  category: Category;
  description: string;
  source: string;
  endpoint: string;
  access: string;
  rows: string;
  status: Status;
}

// รายการชุดข้อมูลและการกำกับดูแล (Data Governance) — ตรงกับ database/*.sql และ API จริง
@Component({
  selector: 'app-data-catalog',
  imports: [FormsModule, RouterLink],
  templateUrl: './data-catalog.html',
  styleUrl: './data-catalog.css',
})
export class DataCatalog {
  protected readonly categories: (Category | null)[] = [null, 'พัสดุ', 'สถิติ', 'โมเดล', 'ระบบ'];
  protected readonly category = signal<Category | null>(null);
  protected readonly query = signal('');

  protected readonly datasets: Dataset[] = [
    { name: 'Parcels', category: 'พัสดุ', description: 'ข้อมูลพัสดุและสถานะล่าสุด (ไม่มีชื่อ/เบอร์โทร)', source: 'ตาราง Parcel',
      endpoint: 'GET /api/v1/parcels/{no}', access: 'ทุกคน', rows: '100,000', status: 'พร้อมใช้งาน' },
    { name: 'ParcelEvents', category: 'พัสดุ', description: 'เหตุการณ์ติดตามรายพัสดุ 5 ขั้น', source: 'ตาราง TrackingEvent',
      endpoint: 'GET /api/v1/parcels/{no}/events', access: 'ทุกคน', rows: '497,314', status: 'พร้อมใช้งาน' },
    { name: 'MonthlySummary', category: 'สถิติ', description: 'สถิติสรุปรายเดือน: จำนวน นำจ่าย ล่าช้า อัตราตรงเวลา', source: 'sp_GetMonthlySummary',
      endpoint: 'GET /api/v1/stats/summary', access: 'ผู้ดูแลข้อมูล', rows: 'ตามช่วงวันที่', status: 'พร้อมใช้งาน' },
    { name: 'BranchDelays', category: 'สถิติ', description: 'อันดับสาขาต้นทางที่ส่งล่าช้า', source: 'sp_GetBranchDelays',
      endpoint: 'GET /api/v1/branches/delays', access: 'ผู้ดูแลข้อมูล', rows: '≤ 20', status: 'พร้อมใช้งาน' },
    { name: 'DelayRisk', category: 'โมเดล', description: 'ผลคาดการณ์ความเสี่ยงล่าช้า พร้อมปัจจัยรายชิ้น', source: 'Python model → DelayPrediction',
      endpoint: 'GET /api/v1/predictions', access: 'เจ้าหน้าที่', rows: '~1,020 / รอบ', status: 'ทดลอง' },
    { name: 'ApiLogs', category: 'ระบบ', description: 'บันทึกการเรียก API (IP ปิดส่วนท้าย, เก็บ 30 วัน)', source: 'MongoDB',
      endpoint: 'GET /api/v1/logs', access: 'ผู้ดูแลระบบ', rows: 'ตามการใช้งาน', status: 'พร้อมใช้งาน' },
    { name: 'Customer', category: 'พัสดุ', description: 'ผู้ส่ง/ผู้รับ: ชื่อ เบอร์โทร ที่อยู่ (ข้อมูลส่วนบุคคล)', source: 'ตาราง Customer',
      endpoint: '— ไม่เปิดผ่าน API', access: 'ไม่มี', rows: '20,000', status: 'ไม่เปิดเผย' },
  ];

  protected readonly visible = computed(() => {
    const cat = this.category();
    const q = this.query().trim().toLowerCase();
    return this.datasets.filter(d =>
      (!cat || d.category === cat) &&
      (!q || [d.name, d.description, d.source, d.endpoint].some(v => v.toLowerCase().includes(q))));
  });

  protected count(cat: Category | null): number {
    return cat ? this.datasets.filter(d => d.category === cat).length : this.datasets.length;
  }

  protected readonly summarySchema = [
    { column: 'month', type: 'string', description: 'เดือนที่รับฝาก (yyyy-MM)' },
    { column: 'totalParcels', type: 'int', description: 'จำนวนพัสดุทั้งหมด' },
    { column: 'deliveredParcels', type: 'int', description: 'นำจ่ายแล้ว' },
    { column: 'delayedParcels', type: 'int', description: 'นำจ่ายหลังกำหนด' },
    { column: 'onTimeRate', type: 'decimal | null', description: 'อัตราส่งตรงเวลา (%)' },
    { column: 'avgDeliveryDays', type: 'decimal | null', description: 'เวลานำส่งเฉลี่ย (วัน)' },
  ];

  protected statusCss(s: Status): string {
    return s === 'พร้อมใช้งาน' ? 'badge-low' : s === 'ทดลอง' ? 'badge-med' : 'badge-high';
  }
}
