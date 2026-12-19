$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

$Adb = Join-Path $env:LOCALAPPDATA "Android\Sdk\platform-tools\adb.exe"
if (-not (Test-Path $Adb)) { $Adb = "adb" }

Write-Host "=== 1. Checking Connected Android Devices via ADB ===" -ForegroundColor Cyan
$devicesOut = & $Adb devices
Write-Host $devicesOut
$online = $devicesOut | Where-Object { $_ -match "\sdevice$" }
if (-not $online) {
    Write-Error "No connected Android device/emulator found. Connect your phone (USB Debugging ON) or boot an emulator first."
    exit 2
}

Write-Host "`n=== 2. Running 750 Android Unit, Native Manifest & i18n Checks ===" -ForegroundColor Cyan
node android_unit_tests.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n=== 3. Starting Appium 2 Server (UiAutomator2 + ChromeDriver Autodownload) ===" -ForegroundColor Cyan
$AppiumLog = Join-Path $ScriptDir "reports\appium_server.log"
New-Item -ItemType Directory -Force -Path (Join-Path $ScriptDir "reports") | Out-Null

$npxExe = (Get-Command npx.cmd -ErrorAction SilentlyContinue).Source
if (-not $npxExe) { $npxExe = "npx.cmd" }

$appiumProc = Start-Process -FilePath $npxExe `
    -ArgumentList "appium", "--port", "4723", "--allow-insecure", "uiautomator2:chromedriver_autodownload" `
    -RedirectStandardOutput $AppiumLog `
    -RedirectStandardError "$AppiumLog.err" `
    -PassThru `
    -WindowStyle Hidden

try {
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        try {
            $resp = Invoke-WebRequest -Uri "http://127.0.0.1:4723/status" -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200) { $ready = $true; break }
        } catch {}
        Start-Sleep -Seconds 1
    }
    if (-not $ready) {
        Write-Error "Appium server failed to start on port 4723. Check $AppiumLog"
        exit 3
    }

    Write-Host "Appium ready on http://127.0.0.1:4723" -ForegroundColor Green
    Write-Host "`n=== 4. Running 250 Appium E2E & Security Tests + Generating 1000-Case Excel Analysis ===" -ForegroundColor Cyan
    .\.venv\Scripts\python.exe e2e_appium_suite.py
    $suiteExit = $LASTEXITCODE
}
finally {
    if ($appiumProc -and -not $appiumProc.HasExited) {
        Stop-Process -Id $appiumProc.Id -Force -ErrorAction SilentlyContinue
    }
}

exit $suiteExit
