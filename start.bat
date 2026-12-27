@echo off
cd /d "%~dp0"
if not exist node_modules call npm run setup
if errorlevel 1 goto end
call npm start
:end
pause
