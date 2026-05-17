$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$resolvedRoot = (Resolve-Path -LiteralPath $projectRoot).Path
$motaRoot = Split-Path -Parent $resolvedRoot
$workspaceRoot = Join-Path $motaRoot 'MotaAIWorkspace'
$logRoot = Join-Path $motaRoot 'logs'
$releaseRoot = Join-Path $resolvedRoot 'release'

New-Item -ItemType Directory -Force -Path $workspaceRoot, $logRoot | Out-Null
$env:MOTA_AI_WORKSPACE = $workspaceRoot

$portableApp = Get-ChildItem -Path $releaseRoot -Filter 'MotaAI-Wending-*.exe' -File -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
$unpackedApp = Join-Path $releaseRoot 'win-unpacked\墨塔AI.exe'

if ($portableApp) {
  $runningPortable = Get-Process -Name $portableApp.BaseName -ErrorAction SilentlyContinue |
    Where-Object {
      try {
        $_.Path -eq $portableApp.FullName
      } catch {
        $false
      }
    }

  if (-not $runningPortable) {
    Start-Process -FilePath $portableApp.FullName -WorkingDirectory $resolvedRoot -WindowStyle Normal
  }
  exit 0
}

if (Test-Path -LiteralPath $unpackedApp) {
  $runningUnpacked = Get-Process -Name '墨塔AI' -ErrorAction SilentlyContinue |
    Where-Object {
      try {
        $_.Path -eq $unpackedApp
      } catch {
        $false
      }
    }

  if (-not $runningUnpacked) {
    Start-Process -FilePath $unpackedApp -WorkingDirectory (Split-Path -Parent $unpackedApp) -WindowStyle Normal
  }
  exit 0
}

$runningElectron = Get-Process -Name electron -ErrorAction SilentlyContinue |
  Where-Object {
    try {
      $_.Path -like "$resolvedRoot*"
    } catch {
      $false
    }
  }

if ($runningElectron) {
  exit 0
}

$outLog = Join-Path $logRoot 'preview.out.log'
$errLog = Join-Path $logRoot 'preview.err.log'

Start-Process `
  -FilePath 'npm.cmd' `
  -ArgumentList @('run', 'dev') `
  -WorkingDirectory $resolvedRoot `
  -RedirectStandardOutput $outLog `
  -RedirectStandardError $errLog `
  -WindowStyle Hidden
