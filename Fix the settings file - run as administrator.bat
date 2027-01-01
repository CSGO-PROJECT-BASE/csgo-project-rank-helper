@echo off
rem Repairs "operation not permitted" on its settings file.
title CS:GO Project rank helper - fix the settings file
cd /d "%~dp0"

echo This fixes "EPERM: operation not permitted" on rank_helper.cfg.
echo Close the rank helper window before you carry on.
echo.
pause

if not exist "rank_helper.cfg" goto nofile

echo Keeping a copy first: rank_helper.cfg.bak-before-fix
attrib -r -h -s "rank_helper.cfg" >nul 2>nul
copy /y "rank_helper.cfg" "rank_helper.cfg.bak-before-fix" >nul
if errorlevel 1 echo Could not make the copy. Carrying on anyway.

echo Taking ownership of the file...
takeown /f "rank_helper.cfg" >nul 2>nul
if errorlevel 1 goto noadmin

echo Giving your account full control of it...
icacls "rank_helper.cfg" /grant "%USERNAME%":F >nul
if errorlevel 1 goto noadmin

echo Checking the helper can write to it now...
(type nul >> "rank_helper.cfg") 2>nul
if errorlevel 1 goto stillblocked

echo.
echo ============================================================
echo  FIXED. Double-click "Start Rank Helper.bat" and wait for
echo  "Ready for the bot".
echo ============================================================
pause
exit /b 0

:nofile
echo.
echo There is no rank_helper.cfg in this folder. Nothing to fix.
echo Start the helper and it makes a new one. You will need to sign in to Steam
echo again and put the new token in the bot's .env as RANK_HELPER_TOKEN.
pause
exit /b 1

:noadmin
echo.
echo This needs administrator rights. Close this window, right-click this file
echo and choose "Run as administrator".
pause
exit /b 1

:stillblocked
echo.
echo Windows is still blocking the file. Most likely Windows Security is blocking it:
echo   Open Windows Security, then "Virus and threat protection", then
echo   "Protection history". If it blocked node.exe or rank_helper.cfg, choose Allow.
echo   Also check "Ransomware protection" - if "Controlled folder access" is on,
echo   add node.exe as an allowed app.
echo Then run this file again.
pause
exit /b 1
