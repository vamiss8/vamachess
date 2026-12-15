@echo off
setlocal
cd /d "%~dp0"
where py.exe >nul 2>nul
if not errorlevel 1 (
    py.exe -3 "%~dp0trainer_server.py"
    if not errorlevel 1 exit /b 0
    pause
    exit /b 1
)
where python.exe >nul 2>nul
if not errorlevel 1 (
    python.exe "%~dp0trainer_server.py"
    if not errorlevel 1 exit /b 0
    pause
    exit /b 1
)
echo Python 3.9 or newer is required to launch vamachess.
pause
