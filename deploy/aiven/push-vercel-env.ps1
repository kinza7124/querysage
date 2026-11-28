# Copies the demo database settings (deploy/aiven/.env.vercel, written by setup_demo_db.py)
# into the Vercel project's Production and Preview environment variables, then rebuilds production.
#   pwsh -ExecutionPolicy Bypass -File deploy/aiven/push-vercel-env.ps1      (or powershell.exe)
$ErrorActionPreference = "Stop"
$envFile = Join-Path $PSScriptRoot ".env.vercel"
if (-not (Test-Path $envFile)) { throw "Run 'python deploy/aiven/setup_demo_db.py' first." }
Push-Location (Join-Path $PSScriptRoot "..\..\app\frontend")
try {
  foreach ($line in Get-Content $envFile) {
    if ($line -notmatch "^\s*([A-Z_]+)=(.*)$") { continue }
    $name, $value = $Matches[1], $Matches[2]
    foreach ($target in "production", "preview") {
      npx -y vercel@latest env rm $name $target --yes 2>$null | Out-Null
      $value | npx -y vercel@latest env add $name $target 2>&1 | Out-Null
    }
    Write-Host "set $name"
  }
  # Rebuild the current production deployment (from git) so the function picks up the settings.
  # A plain `vercel deploy` from app/frontend fails: the project's root directory is app/frontend.
  Write-Host "Rebuilding production..."
  npx -y vercel@latest redeploy querysage-nu.vercel.app --target production
} finally { Pop-Location }
