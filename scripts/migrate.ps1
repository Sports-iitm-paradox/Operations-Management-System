param([ValidateSet('local','production')][string]$Target = 'local')
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
$Python = Join-Path $Root '.venv\Scripts\python.exe'
if (-not (Test-Path $Python)) { throw 'Virtual environment missing. Run .\scripts\setup-local.ps1 first.' }
if (Test-Path '.env') {
  Get-Content '.env' | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
      $parts = $line -split '=', 2; $key = $parts[0].Trim(); $value = $parts[1].Trim().Trim('"').Trim("'")
      if ($key -and -not [Environment]::GetEnvironmentVariable($key)) { [Environment]::SetEnvironmentVariable($key, $value, 'Process') }
    }
  }
}
if (-not $env:DATABASE_URL) { $env:DATABASE_URL = 'sqlite:///./festops.db' }
$Db = $env:DATABASE_URL
if ($Db -match '@([^/:]+)') { $HostName = $Matches[1] } elseif ($Db.StartsWith('sqlite')) { $HostName = 'local SQLite file' } else { $HostName = 'configured database (host not parsed)' }
Write-Host "Target: $Target | Database host: $HostName" -ForegroundColor Cyan
if ($Target -eq 'production') {
  Write-Warning 'This changes the production schema. Confirm you have a recent database backup and verified the DATABASE_URL.'
  $answer = Read-Host 'Type MIGRATE-PRODUCTION to continue'
  if ($answer -cne 'MIGRATE-PRODUCTION') { throw 'Production migration cancelled.' }
} else {
  $answer = Read-Host 'Proceed with migration on the displayed target? [y/N]'
  if ($answer -notin @('y','Y','yes','YES')) { throw 'Migration cancelled.' }
}
& $Python -m alembic current
if ($LASTEXITCODE -ne 0) { throw 'Could not read Alembic revision. Verify DATABASE_URL and migrations configuration.' }
& $Python -m alembic upgrade head
if ($LASTEXITCODE -ne 0) { throw 'Migration failed. Stop here and inspect the error; do not stamp the revision.' }
& $Python -m alembic current
if ($LASTEXITCODE -ne 0) { throw 'Could not verify resulting migration revision.' }
Write-Host 'Migration completed and current revision verified.' -ForegroundColor Green
