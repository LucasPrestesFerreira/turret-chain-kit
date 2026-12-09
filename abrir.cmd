@echo off
rem Abre o Turret Chain Kit no navegador (Windows). Deixe a janela do servidor aberta enquanto usa.
cd /d "%~dp0"
start "Turret Chain Kit - servidor (feche para parar)" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1" -Port 5173
timeout /t 2 /nobreak >nul
start "" http://localhost:5173/
