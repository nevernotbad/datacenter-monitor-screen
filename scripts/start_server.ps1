$ProjectRoot = Split-Path -Parent $PSScriptRoot
$BundledPython = "C:\Users\a\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
$Node = (Get-Command node -ErrorAction SilentlyContinue).Source
$NpmCmd = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
$Npm = if ($NpmCmd) { $NpmCmd } else { (Get-Command npm -ErrorAction SilentlyContinue).Source }

if (Test-Path -LiteralPath $BundledPython) {
  $Python = $BundledPython
} else {
  $Python = (Get-Command python -ErrorAction SilentlyContinue).Source
}

if (-not $Python) {
  $Python = (Get-Command py -ErrorAction SilentlyContinue).Source
}

Set-Location $ProjectRoot

if ($Node) {
  & $Node .\scripts\sync_public_data.mjs
}

if ($Npm -and (Test-Path -LiteralPath ".\node_modules\vite")) {
  & $Npm run dev
  exit $LASTEXITCODE
}

if ($Python -and (Test-Path -LiteralPath ".\dist\index.html")) {
  Set-Location (Join-Path $ProjectRoot "dist")
  & $Python -m http.server 8089
  exit $LASTEXITCODE
}

throw "未检测到 node_modules/vite 或 dist/index.html。请先运行 npm install，然后执行 npm run dev。"
