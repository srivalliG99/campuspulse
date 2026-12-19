@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run_appium_suite.ps1"
exit /b %ERRORLEVEL%
