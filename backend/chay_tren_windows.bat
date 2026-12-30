@echo off
rem Bam dup vao tep nay de chay may chu ShieldPay tren Windows.
rem Tep .bat chi viet khong dau, vi cmd doc sai chu co dau. Phan con lai nam trong run_server_windows.py.
title ShieldPay
chcp 65001 >nul
set "PYTHONUTF8=1"
cd /d "%~dp0"

if not exist requirements.txt (
  echo Hay giai nen tep ZIP truoc: bam chuot phai vao tep ZIP, chon Extract All, roi mo thu muc vua giai nen.
  pause
  exit /b 1
)

echo Dang tim Python...
set "PY="
set "CHECK=import sys; sys.exit(sys.version_info < (3, 9) or sys.maxsize < 2**32)"
py -3 -c "%CHECK%" >nul 2>nul
if not errorlevel 1 set "PY=py -3"
if not defined PY python -c "%CHECK%" >nul 2>nul
if not defined PY if not errorlevel 1 set "PY=python"
if not defined PY (
  echo May chua co Python 3.9 tro len, ban 64-bit. Hay cai tu https://www.python.org/downloads/windows/ roi bam dup lai tep nay.
  pause
  exit /b 1
)

%PY% run_server_windows.py prepare
if not errorlevel 1 .venv\Scripts\python.exe run_server_windows.py
echo.
pause
