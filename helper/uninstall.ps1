# Removes the Area to SVG clipboard helper registration.
$key = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.areatosvg.clipboard"
if (Test-Path $key) { Remove-Item -Path $key -Force }
Remove-Item -Path (Join-Path $PSScriptRoot "com.areatosvg.clipboard.json"), (Join-Path $PSScriptRoot "area_to_svg_host.bat") -ErrorAction SilentlyContinue
Write-Host "Uninstalled."
