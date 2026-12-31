@echo off
rem 2026-12-31 (Mira): one double-click = build + deploy to the live site (Firebase Hosting only; no rules, no database).
title WorshipTech-Pro - Deploy to live site
cd /d "%~dp0"

echo.
echo [1/2] Building...
call npm run build
if errorlevel 1 goto buildfail

echo.
echo [2/2] Deploying to worshiptech-pro.web.app...
call npx --yes firebase-tools deploy --only hosting --project worshiptech-pro
if not errorlevel 1 goto done

echo.
echo Deploy did not finish. Trying the Firebase login, then deploying again...
call npx --yes firebase-tools login
call npx --yes firebase-tools deploy --only hosting --project worshiptech-pro
if errorlevel 1 goto deployfail

:done
echo.
echo DONE. The live site is updated: https://worshiptech-pro.web.app
pause
exit /b 0

:buildfail
echo.
echo BUILD FAILED. Nothing was deployed. Send Mira a picture of this window.
pause
exit /b 1

:deployfail
echo.
echo DEPLOY FAILED. The live site did not change. Send Mira a picture of this window.
pause
exit /b 1
