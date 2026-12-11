<# Aether Rift: Unity batchmode exporter driver for the Spark asset pipeline.
Usage:
  powershell -File tools/spark/unity-export.ps1 -ProjectPath 'C:\...\AetherRiftAssets' [-Category characters] [-ExportFilter Valkyrie] [-CheckOnly] [-DryRun] [-SkipUnity]
Backend: `unity` CLI (`unity run`, auto editor version) when available,
else raw Unity.exe batchmode. Override with -UnityCli / -UnityExe.
Steps: runs Unity headless (SparkExporter.Export.Run) writing GLBs to ExportDir,
then validates each GLB with tools/spark/validate.mjs (full import unless -CheckOnly).
-CheckOnly rehearses the whole pipeline with zero repo writes: Unity exports
to a fresh temp dir and the validator runs with --check-only (no manifest write).
Exit 0: Unity ok and no invalid assets. Exit 1: Unity/export/validation failure. Exit 2: bad arguments.
#>
param(
  [string]$UnityExe,
  [string]$UnityCli,
  [string]$ProjectPath,
  [string]$ExportDir,
  [string]$Category = 'characters',
  [string]$ExportFilter,
  [string]$ExportOne,
  [string]$ClipFolders,
  [switch]$NoRemap,
  [string]$UnityLog,
  [switch]$CheckOnly,
  [switch]$SkipUnity,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not $ExportDir) { $ExportDir = Join-Path $RepoRoot 'public\assets\spark\characters' }
if ($CheckOnly -and -not $SkipUnity -and -not $PSBoundParameters.ContainsKey('ExportDir')) {
  $ExportDir = Join-Path $env:TEMP ("spark-check-{0:yyyyMMdd-HHmmss}" -f (Get-Date))
}
if (-not $UnityLog) { $UnityLog = Join-Path $env:TEMP ("spark-unity-{0:yyyyMMdd-HHmmss}.log" -f (Get-Date)) }
$Validator = Join-Path $RepoRoot 'tools\spark\validate.mjs'

function Find-UnityCli {
  param([string]$Hint)
  if ($Hint) { if (Test-Path $Hint) { return $Hint }; Fail "Unity CLI not found at: $Hint" 2 }
  $cmd = Get-Command unity -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $local = Join-Path ${env:LOCALAPPDATA} 'Unity\bin\unity.exe'
  if (Test-Path $local) { return $local }
  return $null
}

function Find-Unity {
  param([string]$Hint)
  if ($Hint) { if (Test-Path $Hint) { return $Hint }; Fail "Unity not found at: $Hint" 2 }
  $hub = Join-Path ${env:ProgramFiles} 'Unity\Hub\Editor'
  if (Test-Path $hub) {
    $found = Get-ChildItem $hub -Directory | Sort-Object Name -Descending | ForEach-Object {
      Join-Path $_.FullName 'Editor\Unity.exe'
    } | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($found) { return $found }
  }
  $cmd = Get-Command Unity.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

function Fail {
  param([string]$Message, [int]$Code)
  [Console]::Error.WriteLine("ERROR: $Message")
  exit $Code
}

function Get-AssetId {
  param([string]$BaseName)
  $id = $BaseName.ToLowerInvariant() -replace '[^a-z0-9]+', '-'
  return $id.Trim('-')
}

function Invoke-Validation {
  param([string[]]$Files)
  $results = @()
  foreach ($f in $Files) {
    $id = Get-AssetId ([System.IO.Path]::GetFileNameWithoutExtension($f))
    $vargs = @($Validator, $f, "--category=$Category", "--id=$id")
    if ($CheckOnly) { $vargs += '--check-only' }
    $json = & node $vargs | Out-String
    $status = 'unknown'
    try { $status = (ConvertFrom-Json $json).status } catch { $status = "error: $json" }
    $results += [pscustomobject]@{ File = $f; Id = $id; Status = $status }
    Write-Host "VALIDATE $id -> $status"
  }
  return $results
}

$cli = Find-UnityCli $UnityCli
$bin = $null
$backend = $null
$runArgs = @()
if ($cli) {
  $backend = 'unity-cli'
  $bin = $cli
  $runArgs = @('--no-banner', '--non-interactive', 'run', $ProjectPath, '--log-file', $UnityLog, '--',
    '-executeMethod', 'SparkExporter.Export.Run', '-exportPath', $ExportDir)
} else {
  $backend = 'unity-exe'
  $bin = Find-Unity $UnityExe
  $runArgs = @('-batchmode', '-nographics', '-projectPath', $ProjectPath,
    '-executeMethod', 'SparkExporter.Export.Run', '-exportPath', $ExportDir)
}
if ($ExportFilter) { $runArgs += @('-exportFilter', $ExportFilter) }
if ($ExportOne) { $runArgs += @('-exportOne', $ExportOne) }
if ($ClipFolders) { $runArgs += @('-clipFolders', $ClipFolders) }
if ($NoRemap) { $runArgs += '-noRemap' }
if ($backend -eq 'unity-exe') { $runArgs += @('-quit', '-logFile', $UnityLog) }

if ($DryRun) {
  Write-Output "DRY-RUN spark unity export"
  Write-Output "  backend   : $backend"
  Write-Output "  binary    : $(if ($bin) { $bin } else { '(not installed)' })"
  Write-Output "  project   : $ProjectPath"
  Write-Output "  exportDir : $ExportDir"
  Write-Output "  category  : $Category"
  $shown = if ($bin) { "`"$bin`"" } else { '<unity>' }
  Write-Output "  command   : $shown $($runArgs -join ' ')"
  Write-Output "  validate  : node $Validator <each .glb> --category=$Category --id=<from filename>$(if ($CheckOnly) { ' --check-only' })"
  exit 0
}

if ($SkipUnity) {
  if (-not (Test-Path $ExportDir)) { Fail "ExportDir not found: $ExportDir" 2 }
  $glbs = @(Get-ChildItem $ExportDir -Filter '*.glb' -File | ForEach-Object { $_.FullName })
  if ($glbs.Count -eq 0) { Fail "No .glb files in $ExportDir" 1 }
  $res = Invoke-Validation $glbs
  if ($res | Where-Object { $_.Status -eq 'invalid' -or $_.Status -like 'error*' -or $_.Status -eq 'unknown' }) { exit 1 }
  exit 0
}

if (-not $ProjectPath) { Fail 'Missing -ProjectPath (your Unity project folder). See unity/README.md.' 2 }
if (-not (Test-Path $ProjectPath)) { Fail "ProjectPath not found: $ProjectPath" 2 }
if (-not $bin) {
  Fail 'Neither `unity` CLI nor Unity.exe found. Install Unity Hub + Unity 6.7 LTS (see unity/README.md), or pass -UnityCli/-UnityExe <path>.' 2
}

Write-Output "Running Unity export via $backend (log: $UnityLog) ..."
$p = Start-Process -FilePath $bin -ArgumentList $runArgs -NoNewWindow -Wait -PassThru
$okFiles = @()
if (Test-Path $UnityLog) {
  $okFiles = @(Select-String -Path $UnityLog -Pattern 'SPARK-EXPORT OK (.+)' | ForEach-Object { $_.Matches[0].Groups[1].Value.Trim() })
  $fails = @(Select-String -Path $UnityLog -Pattern 'SPARK-EXPORT FAIL (.+)')
  foreach ($fl in $fails) { Write-Output "EXPORT-FAIL $($fl.Matches[0].Groups[1].Value.Trim())" }
}
if ($p.ExitCode -ne 0) { Fail "$backend exited with code $($p.ExitCode). See $UnityLog" 1 }
if ($okFiles.Count -eq 0) { Fail "Unity ran but exported nothing (no SPARK-EXPORT OK lines). See $UnityLog" 1 }

$res = Invoke-Validation $okFiles
if ($res | Where-Object { $_.Status -eq 'invalid' -or $_.Status -like 'error*' -or $_.Status -eq 'unknown' }) {
  Fail 'One or more assets are invalid (see statuses above). Fix the export and re-run.' 1
}
Write-Output "DONE: $($okFiles.Count) exported, all usable (validated/partial)."
exit 0
