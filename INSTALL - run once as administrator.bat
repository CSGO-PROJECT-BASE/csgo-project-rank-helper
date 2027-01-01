@echo off
rem Sets it up on the VPS, once.
title CS:GO Project rank helper - install
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto nonode

echo Installing the helper's parts. This needs the internet and takes a minute...
call npm ci --omit=dev
if errorlevel 1 goto npmfailed

echo.
echo Opening port 3110 in the Windows firewall so the Discord bot can reach the helper...
netsh advfirewall firewall delete rule name="CSGO Project rank helper" >nul 2>nul
netsh advfirewall firewall add rule name="CSGO Project rank helper" dir=in action=allow protocol=TCP localport=3110 >nul
if errorlevel 1 goto noadmin

echo Making it start by itself whenever this server restarts...
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\CSGO Project rank helper.bat"
> "%STARTUP%" echo @echo off
>> "%STARTUP%" echo start "" /d "%~dp0" "%~dp0Start Rank Helper.bat"

echo.
echo ============================================================
echo  DONE. Now double-click "Start Rank Helper.bat".
echo ============================================================
pause
exit /b 0

:nonode
echo.
echo Node.js is not installed on this machine.
echo Install the LTS version from https://nodejs.org (click Next through the installer),
echo then run this file again.
pause
exit /b 1

:npmfailed
echo.
echo INSTALL FAILED. Take a screenshot of this window before you close it.
pause
exit /b 1

:noadmin
echo.
echo Could not open the firewall port. Close this window, right-click this file
echo and choose "Run as administrator".
pause
exit /b 1
