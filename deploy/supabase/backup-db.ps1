param(
  [string]$BackupDir = "E:\Thebeebasket-db-backups\supabase"
)

$ErrorActionPreference = "Stop"

$dbUrl = $env:SUPABASE_DATABASE_URL
if ([string]::IsNullOrWhiteSpace($dbUrl)) {
  Write-Error "Set SUPABASE_DATABASE_URL in your shell before running this script. Never hardcode credentials in this file."
  exit 1
}

if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) {
  Write-Error "pg_dump was not found in PATH. Install PostgreSQL client tools (or add PostgreSQL bin directory to PATH)."
  exit 1
}

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$outFile = Join-Path $BackupDir "thebeebasket-supabase-$timestamp.dump"

pg_dump --format=custom --no-owner --no-acl --dbname="$dbUrl" --file="$outFile"
if ($LASTEXITCODE -ne 0) {
  Write-Error "pg_dump failed with exit code $LASTEXITCODE."
  exit $LASTEXITCODE
}

Write-Host "Backup created: $outFile"
