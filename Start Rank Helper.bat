@echo off
rem Starts it. The window stays open.
title CS:GO Project rank helper
cd /d "%~dp0"
:again
node rank_helper.js
echo.
echo The rank helper stopped. It starts again in 10 seconds.
echo Close this window if you want it to stay stopped.
timeout /t 10 /nobreak >nul
goto again
