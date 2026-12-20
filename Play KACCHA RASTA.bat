@echo off
title KACCHA RASTA
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed to run the game. Install it from https://nodejs.org and open this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Getting the game ready, only the first time...
  call npm install --no-fund --no-audit
  if errorlevel 1 ( pause & exit /b 1 )
)
echo Preparing the game...
call npm run local --silent
pause
