# build-release.ps1 — รวมไฟล์สำหรับ Deploy เป็น publish\parcelhub-release.zip
# รันจากโฟลเดอร์หลักของโปรเจกต์:  powershell -ExecutionPolicy Bypass -File deploy\build-release.ps1
#
#   publish\release\
#     api\        ASP.NET Core (Release) + wwwroot = หน้าเว็บ Angular
#     ml\         predict.py, train.py, features.py, requirements.txt, model\
#     database\   สคริปต์ SQL (05_predictions.sql สำหรับเครื่องที่มีฐานข้อมูลอยู่แล้ว)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'publish\release'
$zip = Join-Path $root 'publish\parcelhub-release.zip'

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force $out | Out-Null

Write-Host '1/4 Build Angular (production)'
Push-Location (Join-Path $root 'web')
npx ng build --configuration production
if ($LASTEXITCODE -ne 0) { throw 'ng build failed' }
Pop-Location

Write-Host '2/4 Publish API (Release)'
dotnet publish (Join-Path $root 'api\ParcelHub.Api.csproj') -c Release -o (Join-Path $out 'api') --nologo
if ($LASTEXITCODE -ne 0) { throw 'dotnet publish failed' }
Copy-Item (Join-Path $root 'web\dist\web\browser') (Join-Path $out 'api\wwwroot') -Recurse

Write-Host '3/4 Copy ML and SQL scripts'
$ml = New-Item -ItemType Directory -Force (Join-Path $out 'ml')
Copy-Item (Join-Path $root 'ml\*.py'), (Join-Path $root 'ml\requirements.txt') $ml
Copy-Item (Join-Path $root 'ml\model') (Join-Path $ml 'model') -Recurse
$db = New-Item -ItemType Directory -Force (Join-Path $out 'database')
Copy-Item (Join-Path $root 'database\*.sql') $db

Write-Host '4/4 Zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $out '*') -DestinationPath $zip
Write-Host "Done: $zip ($([math]::Round((Get-Item $zip).Length / 1MB, 1)) MB)"
