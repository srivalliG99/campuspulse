# CampusPulse Android Appium 1,000-Case E2E & Excel Analysis Suite

Dedicated Appium 2 (`UiAutomator2` + Hybrid WebView) test suite and Excel Analysis reporter for the **CampusPulse** Android application (`com.campuspulse.app`).

## Folder Structure

- `android_unit_tests.mjs` — Executes **750** real checks covering smart categorization (`categorizer.js`), formal grammar polishing (`grammarPolisher.js`), validation & sorting helpers (`uiHelpers.js`), 4-language translation parity (`en`, `ta`, `hi`, `te`), Android APK/Manifest permissions, launcher/adaptive icons, `MainActivity` hardware hooks, and mobile UI feature contracts.
- `e2e_appium_suite.py` — Executes **250** live Android Appium tests (**125** Functionality E2E across `NATIVE_APP` & `WEBVIEW_com.campuspulse.app` + **125** OWASP / Mobile Security checks) against `app-debug.apk`.
- `generate_excel_report.py` — Merges all **1,000** cases (`125 + 125 + 750`) into a multi-sheet Excel Analysis workbook (`reports/CampusPulse_Android_Appium_Report.xlsx`) with KPI cards, module breakdown tables, stacked bar chart, outcome pie chart, Markdown summary (`reports/android_test_summary.md`), and JSON telemetry (`reports/all_test_results.json`).
- `run_appium_suite.ps1` — One-click PowerShell runner that verifies ADB device connectivity, runs the 750 unit checks, starts local Appium 2 with ChromeDriver autodownload, runs all 250 Appium device tests, generates the 1,000-case Excel Analysis report, and stops Appium cleanly.

## Prerequisites & Setup Already Installed

- Python `.venv` (`Appium-Python-Client`, `selenium`, `openpyxl`, `requests`)
- Local Appium 2 (`appium@2.19.0`) + `uiautomator2@3.10.0` driver

## How to Run All 1,000 Tests End-to-End

1. Plug in your Android phone (e.g., **vivo V2544**) via USB with **USB Debugging** (and **Install via USB** if on Vivo) enabled, **or** start an Android Emulator.
2. Verify ADB detects the device:
   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" devices
   ```
3. Run the complete 1,000-case Appium + Excel Analysis suite:
   ```powershell
   Set-Location "c:\Users\Sriva\OneDrive\Desktop\final year project PDD\campus-grievance\android-app\appium-tests"
   .\run_appium_suite.cmd
   ```
4. Open the generated Excel Analysis report at `reports\CampusPulse_Android_Appium_Report.xlsx`.
