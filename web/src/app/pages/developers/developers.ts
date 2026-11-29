import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

interface Endpoint {
  method: 'GET' | 'POST';
  path: string;
  description: string;
  access: string;
}

// คู่มือนักพัฒนาสำหรับระบบอื่นในองค์กร — ตัวอย่างโค้ดเก็บเป็น string เพื่อแสดงใน <pre>
@Component({
  selector: 'app-developers',
  imports: [RouterLink],
  templateUrl: './developers.html',
  styleUrl: './developers.css',
})
export class Developers {
  protected readonly sections = [
    { id: 'start', label: 'เริ่มต้นใช้งาน' },
    { id: 'auth', label: 'การยืนยันตัวตน' },
    { id: 'endpoints', label: 'รายการ Endpoint' },
    { id: 'samples', label: 'ตัวอย่างโค้ด' },
    { id: 'errors', label: 'รหัสข้อผิดพลาด' },
    { id: 'limits', label: 'การจำกัดความถี่' },
  ];

  protected readonly endpoints: Endpoint[] = [
    { method: 'POST', path: '/auth/login', description: 'รับ JWT (อายุ 60 นาที)', access: 'ทุกคน' },
    { method: 'GET', path: '/auth/me', description: 'ข้อมูลผู้ใช้จาก Token', access: 'เข้าสู่ระบบ' },
    { method: 'GET', path: '/parcels?numbers=A,B', description: 'ค้นหาสูงสุด 10 หมายเลข', access: 'ทุกคน' },
    { method: 'GET', path: '/parcels/{no}', description: 'ข้อมูลและสถานะพัสดุ', access: 'ทุกคน' },
    { method: 'GET', path: '/parcels/{no}/events', description: 'ไทม์ไลน์เหตุการณ์', access: 'ทุกคน' },
    { method: 'GET', path: '/predictions?risk=&top=', description: 'ผลทำนายความเสี่ยงรอบล่าสุด', access: 'เจ้าหน้าที่' },
    { method: 'GET', path: '/predictions/{no}', description: 'ความเสี่ยงของพัสดุ 1 ชิ้น', access: 'เจ้าหน้าที่' },
    { method: 'GET', path: '/stats/summary?from=&to=', description: 'สรุปรายเดือน', access: 'ผู้ดูแลข้อมูล' },
    { method: 'GET', path: '/stats/status?from=&to=', description: 'จำนวนพัสดุตามสถานะ', access: 'ผู้ดูแลข้อมูล' },
    { method: 'GET', path: '/branches/delays?from=&to=&top=', description: 'อันดับสาขาที่ส่งล่าช้า', access: 'ผู้ดูแลข้อมูล' },
    { method: 'POST', path: '/predictions/run', description: 'คำนวณความเสี่ยงใหม่', access: 'ผู้ดูแลข้อมูล' },
    { method: 'GET', path: '/logs', description: 'บันทึกการเรียก API', access: 'ผู้ดูแลระบบ' },
  ];

  protected readonly errors = [
    { code: 400, meaning: 'ข้อมูลที่ส่งไม่ถูกต้อง เช่น รูปแบบเลขพัสดุผิด, from > to' },
    { code: 401, meaning: 'ไม่มี Token หรือ Token หมดอายุ — เข้าสู่ระบบใหม่' },
    { code: 403, meaning: 'เข้าสู่ระบบแล้ว แต่บทบาทไม่มีสิทธิ์' },
    { code: 404, meaning: 'ไม่พบพัสดุ' },
    { code: 409, meaning: 'กำลังคำนวณความเสี่ยงอยู่ (กดซ้ำระหว่างรอบเดิมยังไม่เสร็จ)' },
    { code: 429, meaning: 'เรียกถี่เกินกำหนด — รอตามค่า Retry-After (วินาที)' },
  ];

  protected readonly loginSample = `curl -X POST https://thp-parcelhub-demo.duckdns.org/api/v1/auth/login \\
  -H "Content-Type: application/json" \\
  -d '{"username": "steward01", "password": "Demo@2026"}'

# ตอบกลับ
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "expiresIn": 3600,
  "role": "DataSteward",
  "displayName": "ผู้ดูแลข้อมูล (ทดลอง)"
}`;

  protected readonly csharpSample = `using System.Net.Http.Headers;
using System.Net.Http.Json;

var http = new HttpClient { BaseAddress = new Uri("https://thp-parcelhub-demo.duckdns.org/api/v1/") };

var login = await http.PostAsJsonAsync("auth/login",
    new { username = "steward01", password = "Demo@2026" });
var auth = await login.Content.ReadFromJsonAsync<LoginResponse>();
http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth!.Token);

var months = await http.GetFromJsonAsync<List<MonthlySummary>>(
    "stats/summary?from=2026-01-01&to=2026-11-30");

record LoginResponse(string Token, int ExpiresIn, string Role, string DisplayName);
record MonthlySummary(string Month, int TotalParcels, decimal? OnTimeRate);`;

  protected readonly pythonSample = `import requests

BASE = "https://thp-parcelhub-demo.duckdns.org/api/v1"

token = requests.post(f"{BASE}/auth/login",
                      json={"username": "staff01", "password": "Demo@2026"}).json()["token"]

r = requests.get(f"{BASE}/predictions", params={"risk": "High", "top": 20},
                 headers={"Authorization": f"Bearer {token}"})
r.raise_for_status()
for p in r.json():
    print(p["trackingNo"], p["probability"], p["riskLevel"])`;

  protected readonly problemSample = `HTTP/1.1 404 Not Found
Content-Type: application/problem+json

{
  "type": "https://tools.ietf.org/html/rfc9110#section-15.5.5",
  "title": "ไม่พบหมายเลขพัสดุ",
  "status": 404,
  "detail": "EX000000000TH"
}`;

  protected scrollTo(id: string): void {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
