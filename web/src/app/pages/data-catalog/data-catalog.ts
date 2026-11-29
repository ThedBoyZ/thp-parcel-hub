import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

interface Dataset {
  name: string;
  description: string;
  rows: string;
  owner: string;
  classification: 'สาธารณะ' | 'ภายใน' | 'ข้อมูลส่วนบุคคล';
  access: string;
  refresh: string;
}

// รายการชุดข้อมูลและการกำกับดูแล (Data Governance) — เนื้อหาคงที่ ตรงกับ database/*.sql
@Component({
  selector: 'app-data-catalog',
  imports: [RouterLink],
  templateUrl: './data-catalog.html',
  styleUrl: './data-catalog.css',
})
export class DataCatalog {
  protected readonly datasets: Dataset[] = [
    { name: 'Parcel', description: 'พัสดุ 1 แถวต่อ 1 ชิ้น: บริการ น้ำหนัก ระยะทาง เวลารับฝาก/กำหนดถึง/นำจ่าย สถานะล่าสุด',
      rows: '100,000', owner: 'ส่วนปฏิบัติการ', classification: 'ภายใน', access: 'GET /parcels/{no} (ไม่มีข้อมูลบุคคล)', refresh: 'ทันทีเมื่อสถานะเปลี่ยน' },
    { name: 'TrackingEvent', description: 'เหตุการณ์ติดตามพัสดุ: สถานะ สาขา เวลา (3–5 แถวต่อชิ้น)',
      rows: '497,314', owner: 'ส่วนปฏิบัติการ', classification: 'สาธารณะ', access: 'GET /parcels/{no}/events', refresh: 'ทันที' },
    { name: 'Branch', description: 'ที่ทำการและศูนย์คัดแยก: รหัส ชื่อ จังหวัด ภาค พิกัด',
      rows: '36', owner: 'ส่วนบริหารเครือข่าย', classification: 'สาธารณะ', access: 'ผ่าน endpoint อื่น', refresh: 'เมื่อมีการเปลี่ยนแปลง' },
    { name: 'Customer', description: 'ผู้ส่ง/ผู้รับ: ชื่อ เบอร์โทร ที่อยู่ (จำลองด้วย Faker)',
      rows: '20,000', owner: 'ส่วนลูกค้าสัมพันธ์', classification: 'ข้อมูลส่วนบุคคล', access: 'ไม่เปิดผ่าน API', refresh: '–' },
    { name: 'MonthlySummary', description: 'สรุปรายเดือน: จำนวนพัสดุ นำจ่าย ล่าช้า อัตราตรงเวลา เวลานำส่งเฉลี่ย (คำนวณจาก Parcel)',
      rows: 'ตามช่วงวันที่', owner: 'ส่วนบริหารการให้บริการด้านข้อมูล', classification: 'ภายใน', access: 'GET /stats/summary', refresh: 'คำนวณเมื่อเรียก' },
    { name: 'DelayPrediction', description: 'ผลทำนายความเสี่ยงล่าช้า: ความน่าจะเป็น ระดับ ปัจจัยหลัก รุ่นโมเดล (เก็บทุกรอบ)',
      rows: '~1,020 ต่อรอบ', owner: 'ส่วนบริหารการให้บริการด้านข้อมูล', classification: 'ภายใน', access: 'GET /predictions', refresh: 'เมื่อกดคำนวณใหม่' },
  ];

  protected readonly summarySchema = [
    { column: 'month', type: 'string (yyyy-MM)', description: 'เดือนที่รับฝาก' },
    { column: 'totalParcels', type: 'int', description: 'พัสดุที่รับฝากในเดือน' },
    { column: 'deliveredParcels', type: 'int', description: 'นำจ่ายแล้ว' },
    { column: 'delayedParcels', type: 'int', description: 'นำจ่ายหลังกำหนด (IsDelayed = 1)' },
    { column: 'onTimeRate', type: 'decimal(5,2) | null', description: '% ตรงเวลา จากพัสดุที่นำจ่ายแล้ว' },
    { column: 'avgDeliveryDays', type: 'decimal(5,2) | null', description: 'วันเฉลี่ยจากรับฝากถึงนำจ่าย' },
  ];

  protected classCss(c: Dataset['classification']): string {
    return c === 'ข้อมูลส่วนบุคคล' ? 'badge-high' : c === 'ภายใน' ? 'badge-med' : 'badge-low';
  }
}
