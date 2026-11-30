# TAKT v3 Windows Installer & Runtime Verification Script (Section 9.2)
param(
  [string]$ExePath = "release-win\TAKT-Setup-1.0.0.exe"
)

$ErrorActionPreference = "Stop"

Write-Host "[1/4] Checking file signature & metadata..."
if (Test-Path $ExePath) {
  Get-AuthenticodeSignature $ExePath | Format-List Status, StatusMessage, SignerCertificate
  (Get-Item $ExePath).VersionInfo | Format-List ProductName, FileVersion, CompanyName, LegalCopyright
} else {
  Write-Warning "Installer not found at $ExePath. Run 'npm run electron:build' first."
}

Write-Host "[2/4] Checking app.asar contains electron/server.cjs..."
$asar = "release-win\win-unpacked\resources\app.asar"
if (Test-Path $asar) {
  $list = npx asar list $asar
  if ($list -match "electron/server\.cjs") {
    Write-Host "PASS: electron/server.cjs found inside app.asar"
  } else {
    throw "FAIL: electron/server.cjs missing from app.asar"
  }
}

Write-Host "[3/4] Checking listening sockets (TAKT must bind strictly to 127.0.0.1, never 0.0.0.0)..."
netstat -ano | Select-String "LISTENING" | Select-String "127.0.0.1" | Select-Object -First 15

Write-Host "[4/4] Checking desktop logs directory..."
$logDir = Join-Path $env:APPDATA "TAKT\logs"
if (Test-Path $logDir) {
  Get-ChildItem $logDir
} else {
  Write-Host "Log directory ($logDir) will be created on first launch of TAKT."
}
