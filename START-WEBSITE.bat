@echo off
title Smart Timetable - Starting Website
cd /d "%~dp0"

echo.
echo  ========================================
echo   Smart Timetable - AI&DS Branch Portal
echo  ========================================
echo.

where npm >nul 2>&1
if %errorlevel% neq 0 (
  echo  ERROR: Node.js / npm is not installed or not in PATH.
  echo  Please install Node.js from https://nodejs.org
  echo  Then run this file again.
  echo.
  pause
  exit /b 1
)

echo  Checking and installing backend dependencies...
call npm install --prefix backend

echo  Checking and installing frontend dependencies...
call npm install --prefix frontend

echo.
echo  Starting backend + frontend servers...
if defined VITE_DEV_URL (
  echo Your browser will open at %VITE_DEV_URL%
  start "" "%VITE_DEV_URL%"
) else (
  echo Your browser will open at http://localhost:5173
  start "" "http://localhost:5173"
)
echo  Press Ctrl+C to stop both servers.
echo.

start "" "http://localhost:5173"
call npm run dev

pause
