# Start photo2cad locally and expose it on the LAN (no Kubernetes needed).
#
# With nothing set, it uses the default model of the OpenCode config (key, address and model are read
# at run time; that file is NOT modified). To choose another one, set LLM_PROVIDER, LLM_API_KEY,
# LLM_BASE_URL and LLM_MODEL (see README, "Bring your own model").
#
#   powershell -ExecutionPolicy Bypass -File apps\photo2cad\start.ps1
#   $env:PHOTO2CAD_PORT = "8100"   # optional, default 8000

$ErrorActionPreference = "Stop"
$App  = $PSScriptRoot
$Root = (Resolve-Path (Join-Path $App "..\..\..")).Path
$py   = Join-Path $Root ".venv3d\Scripts\python.exe"
if (-not (Test-Path $py)) { $py = "python" }

$cfg = Join-Path $env:USERPROFILE ".config\opencode\opencode.json"
if (-not $env:LLM_PROVIDER -and -not $env:LLM_BASE_URL -and -not $env:MAAS_LLM_BASE_URL -and (Test-Path $cfg)) {
  $opencode = Get-Content $cfg -Raw -Encoding UTF8 | ConvertFrom-Json
  $name, $model = "$($opencode.model)" -split "/", 2
  $options = if ($name) { $opencode.provider.$name.options }
  # The key and the address always come from the same entry, so a key never goes to another server.
  $key = "$($options.apiKey)"
  if ($key -match '^\{env:(\w+)\}$') {
    $key = [Environment]::GetEnvironmentVariable($Matches[1])
  } elseif ($key -match '^\{file:(.+)\}$') {
    $file = $Matches[1] -replace '^~', $env:USERPROFILE
    if (-not [IO.Path]::IsPathRooted($file)) { $file = Join-Path (Split-Path $cfg) $file }
    $key = if (Test-Path $file) { (Get-Content $file -Raw).Trim() }
  }
  if ($options.baseURL -and $key) {
    $env:MAAS_LLM_BASE_URL = $options.baseURL
    $env:MAAS_API_KEY = $key
    if (-not $env:MAAS_LLM_MODEL) { $env:MAAS_LLM_MODEL = $model }
  }
}

$port = if ($env:PHOTO2CAD_PORT) { $env:PHOTO2CAD_PORT } else { "8000" }
$ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
       Where-Object { $_.IPAddress -notmatch '^127\.' -and $_.IPAddress -notmatch '^169\.254\.' } |
       Select-Object -First 1 -ExpandProperty IPAddress)

Write-Host "photo2cad  ->  LAN http://${ip}:$port   local http://127.0.0.1:$port"
$shownModel = if ($env:LLM_MODEL) { $env:LLM_MODEL } else { $env:MAAS_LLM_MODEL }
$shownBase = if ($env:LLM_BASE_URL) { $env:LLM_BASE_URL } else { $env:MAAS_LLM_BASE_URL }
Write-Host "LLM: provider=$env:LLM_PROVIDER model=$shownModel address=$shownBase"
Write-Host "If peers can't connect, allow inbound TCP $port in Windows Firewall."
& $py (Join-Path $App "server\server.py") --lan --port $port
