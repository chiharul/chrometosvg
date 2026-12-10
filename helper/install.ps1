# Registers the Area to SVG clipboard helper with Chrome (current user only).
# Run once:  powershell -ExecutionPolicy Bypass -File helper\install.ps1
$ErrorActionPreference = "Stop"

$name = "com.areatosvg.clipboard"
$extId = "bgjmbpnknocgobcjgobfnkammfjihdgo"   # fixed by the "key" in manifest.json
$dir = $PSScriptRoot

$python = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $python) { $python = (Get-Command py -ErrorAction SilentlyContinue).Source }
if (-not $python) { throw "Python not found on PATH. Install Python 3 and run this again." }

# Chrome launches this .bat, which runs the helper with the Python found above.
$bat = Join-Path $dir "area_to_svg_host.bat"
Set-Content -Path $bat -Encoding ascii -Value "@echo off`r`n`"$python`" -u `"%~dp0area_to_svg_host.py`" %*"

$manifest = Join-Path $dir "$name.json"
$json = @{
  name            = $name
  description     = "Area to SVG clipboard helper"
  path            = $bat
  type            = "stdio"
  allowed_origins = @("chrome-extension://$extId/")
} | ConvertTo-Json
# UTF-8 without a byte-order mark, which Chrome's JSON reader expects.
[System.IO.File]::WriteAllText($manifest, $json, (New-Object System.Text.UTF8Encoding $false))

$key = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$name"
New-Item -Path $key -Force | Out-Null
Set-ItemProperty -Path $key -Name "(default)" -Value $manifest

Write-Host "Installed. Python: $python"
Write-Host "Now remove and re-add the extension (Load unpacked) so it gets its fixed ID: $extId"
