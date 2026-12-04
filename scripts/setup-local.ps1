$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
if (-not (Get-Command py -ErrorAction SilentlyContinue)) { throw 'Python launcher (py) was not found. Install Python 3.11+ and enable Add to PATH.' }
if (-not (Test-Path '.venv\Scripts\python.exe')) {
  Write-Host 'Creating project virtual environment…' -ForegroundColor Cyan
  py -3 -m venv .venv
}
$Python = Join-Path $Root '.venv\Scripts\python.exe'
& $Python -m pip install --upgrade pip
& $Python -m pip install -r requirements.txt
Write-Host "Backend environment ready. Python: $Python" -ForegroundColor Green
Write-Host 'Next: .\scripts\migrate.ps1 -Target local' -ForegroundColor Yellow
if (Test-Path 'frontend\package.json') {
  if (Get-Command npm -ErrorAction SilentlyContinue) {
    Push-Location frontend
    try { npm ci } finally { Pop-Location }
  } else { Write-Warning 'npm was not found; frontend dependencies were skipped.' }
}
