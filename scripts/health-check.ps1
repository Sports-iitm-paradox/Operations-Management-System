param(
  [string]$BaseUrl = "http://localhost:8000",
  [switch]$CheckFrontend
)
$ErrorActionPreference = "Stop"
$BaseUrl = $BaseUrl.TrimEnd("/")
Write-Host "Checking Sports OMS API at $BaseUrl" -ForegroundColor Cyan
try {
  $health = Invoke-RestMethod -Uri "$BaseUrl/api/v1/health" -Method Get -TimeoutSec 12
  if ($health.status -ne "ok") { throw "Health payload unexpected: $($health | ConvertTo-Json -Compress)" }
  Write-Host "API health: OK" -ForegroundColor Green
} catch {
  Write-Host "API health check failed: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
if ($CheckFrontend) {
  try {
    $r = Invoke-WebRequest -Uri "$BaseUrl/" -Method Get -TimeoutSec 12
    if ($r.StatusCode -lt 200 -or $r.StatusCode -ge 400) { throw "Unexpected status $($r.StatusCode)" }
    Write-Host "Frontend response: $($r.StatusCode)" -ForegroundColor Green
  } catch {
    Write-Host "Frontend check failed: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
  }
}
