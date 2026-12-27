@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul

for %%I in ("%~dp0..") do set "PROJECT_ROOT=%%~fI"
cd /d "%PROJECT_ROOT%" || goto :fail

echo ================================================================
echo  KamHajmKon - Step 1: Setup and Environment Check
echo  Project Root: "%PROJECT_ROOT%"
echo ================================================================
echo.

echo [1/6] Checking required tools...
where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found in PATH. Install Node.js 20 or 22 LTS from https://nodejs.org
  goto :fail
)
for /f "delims=" %%V in ('node -v') do echo   Node.js: %%V

where npm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm not found in PATH.
  goto :fail
)
for /f "delims=" %%V in ('npm -v') do echo   npm: %%V

where npx >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npx not found in PATH.
  goto :fail
)

where git >nul 2>&1
if errorlevel 1 (
  echo [WARN] Git not found in PATH. Install Git for Windows before running script 2.
) else (
  for /f "delims=" %%V in ('git --version') do echo   Git: %%V
)

where curl.exe >nul 2>&1
if errorlevel 1 (
  echo [WARN] curl.exe not found in PATH. Script 4 needs curl.exe.
) else (
  echo   curl.exe: OK
)

echo.
echo [2/6] Checking critical project files...
set "MISSING=0"
for %%F in (
  "package.json"
  "vite.config.ts"
  "server.ts"
  "server\eitaaAuth.ts"
  "worker\wrangler.jsonc"
  "worker\src\index.ts"
  "worker\src\eitaaAuth.ts"
  "worker\.dev.vars.example"
  ".env.example"
  ".gitignore"
  "public\.nojekyll"
  ".github\workflows\deploy-pages.yml"
  "DEPLOY.md"
) do (
  if exist "%PROJECT_ROOT%\%%~F" (
    echo   [OK] %%~F
  ) else (
    echo   [MISSING] %%~F
    set "MISSING=1"
  )
)

if "%MISSING%"=="1" (
  echo [ERROR] One or more required files are missing.
  goto :fail
)

echo.
echo [3/6] Checking dependencies...
if not exist "%PROJECT_ROOT%\node_modules" (
  echo   node_modules not found. Running npm install...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    goto :fail
  )
) else (
  echo   node_modules already exists. Skipping install.
)

echo.
echo [4/6] Running frontend TypeScript check...
call npm run typecheck
if errorlevel 1 (
  echo [ERROR] Frontend TypeScript check failed.
  goto :fail
)

echo.
echo [5/6] Running Cloudflare Worker TypeScript check...
call npm run typecheck:worker
if errorlevel 1 (
  echo [ERROR] Worker TypeScript check failed.
  goto :fail
)

echo.
echo [6/6] Running unit and Worker tests...
call npm test
if errorlevel 1 (
  echo [ERROR] Test suite failed.
  goto :fail
)

echo.
echo ================================================================
echo  [SUCCESS] Environment check and all tests passed!
echo  Next step: run scripts\2-connect-and-push-github.cmd
echo ================================================================
pause
exit /b 0

:fail
echo.
echo [STOPPED] Setup and check failed. Fix the error above and retry.
pause
exit /b 1
