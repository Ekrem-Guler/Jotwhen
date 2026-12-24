@echo off
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or newer from https://nodejs.org, then open this file again.
  pause
  exit /b 1
)
call npm run setup
if errorlevel 1 pause
