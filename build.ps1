param([switch]$Installer)

$ErrorActionPreference = "Stop"
$nodeDir = Split-Path -Parent (Get-Command node -ErrorAction SilentlyContinue).Source
if ($nodeDir -and -not (Test-Path (Join-Path $nodeDir "npm.cmd"))) { $nodeDir = $null }
if ($nodeDir) {
  & (Join-Path $nodeDir "node.exe") --version 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) { $nodeDir = $null }
}
if (-not $nodeDir -or -not (Test-Path (Join-Path $nodeDir "node.exe"))) {
  $installs = Join-Path $env:LOCALAPPDATA "Author Software\nvm\installs"
  $nodeDir = Get-ChildItem $installs -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path (Join-Path $_.FullName "node.exe") } |
    Sort-Object Name -Descending |
    Select-Object -First 1 -ExpandProperty FullName
}
if (-not $nodeDir) {
  throw "找不到 Node.js 22.19+。请先安装 Node.js，或在 PATH 中启用它。"
}
$env:PATH = "$nodeDir;$env:PATH"
$env:GOCACHE = Join-Path $PSScriptRoot ".cache\go-build"
if ($Installer) {
  & (Join-Path $nodeDir "npm.cmd") run build
} else {
  & (Join-Path $nodeDir "npm.cmd") run build -- -skip-installer
}
exit $LASTEXITCODE

