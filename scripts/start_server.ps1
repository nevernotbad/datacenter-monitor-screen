$ProjectRoot = Split-Path -Parent $PSScriptRoot
$BundledPython = "C:\Users\a\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"

if (Test-Path -LiteralPath $BundledPython) {
  $Python = $BundledPython
} else {
  $Python = (Get-Command python -ErrorAction SilentlyContinue).Source
}

if (-not $Python) {
  $Python = (Get-Command py -ErrorAction SilentlyContinue).Source
}

if (-not $Python) {
  throw "未找到 Python。请先安装 Python，或在项目根目录运行任意静态服务器。"
}

Set-Location $ProjectRoot
& $Python -m http.server 8088
