@echo off
rem Opens the site in showcase mode from this folder, with no internet needed.
rem Needs Python, which serves the files to the browser on this machine only.
cd /d "%~dp0..\.."
where py >nul 2>nul && (set PY=py) || (set PY=python)
start "Showcase server (close this window when done)" /min %PY% -m http.server 8137 --bind 127.0.0.1
timeout /t 2 /nobreak >nul
start "" "http://localhost:8137/?showcase"
