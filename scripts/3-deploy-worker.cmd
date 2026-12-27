@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul

set "WORKER_NAME=kamhajmkon-api"
set "EXPECTED_ORIGIN=https://itsamirata.github.io"

for %%I in ("%~dp0..") do set "PROJECT_ROOT=%%~fI"
set "WORKER_DIR=%PROJECT_ROOT%\worker"

if not exist "%WORKER_DIR%\wrangler.jsonc" (
  echo [ERROR] Missing "%WORKER_DIR%\wrangler.jsonc"
  goto :fail
)

cd /d "%PROJECT_ROOT%" || goto :fail

echo ================================================================
echo  KamHajmKon - Step 3: Deploy Cloudflare Worker (%WORKER_NAME%)
echo  Worker Dir: "%WORKER_DIR%"
echo ================================================================
echo.

where npx >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npx not found. Install Node.js LTS from https://nodejs.org
  goto :fail
)

echo [1/5] Validating Worker TypeScript (WebWorker-only)...
call npm run typecheck:worker
if errorlevel 1 (
  echo [ERROR] Worker TypeScript check failed.
  goto :fail
)

echo.
echo [2/5] Checking ALLOWED_ORIGINS in worker\wrangler.jsonc...
findstr /c:"%EXPECTED_ORIGIN%" "%WORKER_DIR%\wrangler.jsonc" >nul 2>&1
if errorlevel 1 (
  echo [WARN] Expected origin %EXPECTED_ORIGIN% was not found in wrangler.jsonc!
  set /p "CONT=Continue anyway? [y/N]: "
  if /i not "!CONT!"=="y" goto :fail
) else (
  echo   [OK] Found %EXPECTED_ORIGIN%
)

cd /d "%WORKER_DIR%" || goto :fail

echo.
echo [3/5] Checking Cloudflare authentication (Wrangler)...
call npx --yes wrangler whoami
if errorlevel 1 (
  echo   Not logged in yet. Opening secure Cloudflare browser login...
  call npx --yes wrangler login
  if errorlevel 1 (
    echo [ERROR] Cloudflare login failed.
    goto :fail
  )
)

echo.
echo [4/5] Deploying Worker "%WORKER_NAME%"...
call npx --yes wrangler deploy
if errorlevel 1 (
  echo [ERROR] wrangler deploy failed.
  goto :fail
)

echo.
echo [5/5] Configure encrypted Secret: EITAA_BOT_TOKEN
echo   (Your token is entered directly into Wrangler and NEVER saved to disk or Git.)
set /p "SET_SECRET=Set or update EITAA_BOT_TOKEN secret now? [y/N]: "
if /i "!SET_SECRET!"=="y" (
  call npx --yes wrangler secret put EITAA_BOT_TOKEN
  if errorlevel 1 (
    echo [ERROR] Failed to upload EITAA_BOT_TOKEN secret.
    goto :fail
  )
) else (
  echo   Skipped. Remember to set EITAA_BOT_TOKEN in Cloudflare Dashboard or run:
  echo     cd /d "%WORKER_DIR%" ^&^& npx wrangler secret put EITAA_BOT_TOKEN
)

echo.
echo ================================================================
echo  [SUCCESS] Worker deployed!
echo  Copy your https://%WORKER_NAME%.^<subdomain^>.workers.dev URL
echo  (without trailing slash) and run:
echo    scripts\4-test-worker.cmd https://%WORKER_NAME%.^<subdomain^>.workers.dev
echo ================================================================
pause
exit /b 0

:fail
echo.
echo [STOPPED] Worker deployment failed. Fix the error above and retry.
pause
exit /b 1
