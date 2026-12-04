$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
Write-Host "`nSports OMS release verification" -ForegroundColor Cyan
if (-not (Test-Path ".venv\Scripts\python.exe")) {
  Write-Host "Creating .venv..." -ForegroundColor Yellow
  py -3 -m venv .venv
}
$Python = ".\.venv\Scripts\python.exe"
& $Python -m pip install -r requirements-dev.txt
if ($LASTEXITCODE -ne 0) { throw "Python dependency installation failed." }
& $Python -m compileall -q festops
if ($LASTEXITCODE -ne 0) { throw "Python compile check failed." }
& $Python -m pytest -q
if ($LASTEXITCODE -ne 0) { throw "Backend tests failed." }
if (Test-Path "frontend\package-lock.json") {
  Push-Location frontend
  try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed." }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend production build failed." }
  } finally { Pop-Location }
}
Write-Host "`nChecks passed. This verifies code/tests/build only, not production DB or deployment." -ForegroundColor Green
