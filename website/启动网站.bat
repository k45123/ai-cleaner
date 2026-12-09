@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   AI Cleaner Website - Local Server
echo ============================================
echo.
echo   Local :  http://127.0.0.1:8080
echo   LAN   :  http://10.7.5.210:8080
echo.
echo   Keep this window OPEN while sharing.
echo   Press Ctrl+C to stop the server.
echo ============================================
echo.
python -m http.server 8080 --bind 0.0.0.0
pause
