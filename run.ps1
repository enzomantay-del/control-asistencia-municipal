$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$server = Join-Path $root "server"

if (-not (Test-Path (Join-Path $server "node_modules"))) {
  Set-Location $server
  npm install
}

if (-not (Test-Path (Join-Path $server ".env"))) {
  Copy-Item (Join-Path $server ".env.example") (Join-Path $server ".env")
}

Set-Location $server
npm run dev