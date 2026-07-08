$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Python = "C:\Users\a\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
Set-Location $ProjectRoot
& $Python -m http.server 8088

