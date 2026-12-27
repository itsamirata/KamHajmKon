@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul

for %%I in ("%~dp0..") do set "PROJECT_ROOT=%%~fI"
cd /d "%PROJECT_ROOT%" || goto :fail

echo ================================================================
echo  KamHajmKon - Step 5: Build Production Frontend (dist\)
echo  Project Root: "%PROJECT_ROOT%"
echo ================================================================
echo.

where npm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm not found in PATH. Install Node.js LTS from https://nodejs.org
  goto :fail
)

if not exist "%PROJECT_ROOT%\node_modules" (
  echo [1/5] Installing dependencies...
  call npm install
  if errorlevel 1 goto :fail
) else (
  echo [1/5] node_modules ready.
)

set "API_URL=%~1"
if "%API_URL%"=="" (
  if not "%VITE_API_BASE_URL%"=="" (
    set "API_URL=%VITE_API_BASE_URL%"
  ) else (
    set /p "API_URL=Enter VITE_API_BASE_URL (leave empty for relative /api): "
  )
)

:trim_slash
if not "%API_URL%"=="" if "%API_URL:~-1%"=="/" (
  set "API_URL=%API_URL:~0,-1%"
  goto :trim_slash
)

if "%API_URL%"=="" (
  echo [WARN] VITE_API_BASE_URL is empty. GitHub Pages needs your Worker URL!
  set "VITE_API_BASE_URL="
) else (
  set "VITE_API_BASE_URL=%API_URL%"
  echo   Using VITE_API_BASE_URL=%VITE_API_BASE_URL%
)

echo.
echo [2/5] Running frontend TypeScript check...
call npm run typecheck
if errorlevel 1 goto :fail

echo.
echo [3/5] Running Worker TypeScript check...
call npm run typecheck:worker
if errorlevel 1 goto :fail

echo.
echo [4/5] Running unit and Worker tests...
call npm test
if errorlevel 1 goto :fail

echo.
echo [5/5] Building frontend with Vite into dist\...
call npm run build
if errorlevel 1 goto :fail

if not exist "%PROJECT_ROOT%\dist\index.html" (
  echo [ERROR] dist\index.html was not generated.
  goto :fail
)

if not exist "%PROJECT_ROOT%\dist\.nojekyll" (
  type nul > "%PROJECT_ROOT%\dist\.nojekyll"
)

echo.
echo ================================================================
echo  [SUCCESS] Production build ready in "%PROJECT_ROOT%\dist"
echo  Verified: dist\index.html and dist\.nojekyll exist.
echo ================================================================
pause
exit /b 0

:fail
echo.
echo [STOPPED] Frontend build failed. Review the error above and retry.
pause
exit /b 1
