$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$releaseRoot = Join-Path $projectRoot 'release'
$unpackedRoot = Join-Path $releaseRoot 'win-unpacked'
$version = (Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
$zipPath = Join-Path $releaseRoot "MotaAI-Wending-$version-x64.zip"

if (-not (Test-Path -LiteralPath $unpackedRoot)) {
  throw "Missing packaged app directory: $unpackedRoot. Run npm run pack first."
}

if (Test-Path -LiteralPath $zipPath) {
  Remove-Item -LiteralPath $zipPath -Force
}

Compress-Archive -LiteralPath $unpackedRoot -DestinationPath $zipPath -CompressionLevel Optimal
Write-Host "Created $zipPath"
