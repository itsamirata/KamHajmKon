@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul

set "ALLOWED_ORIGIN=https://itsamirata.github.io"
set "BLOCKED_ORIGIN=https://evil.example.com"
set "WORKER_URL=%~1"

echo ================================================================
echo  KamHajmKon - Step 4: Test Deployed Cloudflare Worker
echo ================================================================
echo.

where curl.exe >nul 2>&1
if errorlevel 1 (
  echo [ERROR] curl.exe not found in PATH. Windows 10/11 includes curl.exe by default.
  goto :fail
)

if "%WORKER_URL%"=="" (
  set /p "WORKER_URL=Enter Worker base URL (e.g. https://kamhajmkon-api.YOUR.workers.dev): "
)

if "%WORKER_URL%"=="" (
  echo [ERROR] Worker URL is required.
  goto :fail
)

:trim_slash
if "%WORKER_URL:~-1%"=="/" (
  set "WORKER_URL=%WORKER_URL:~0,-1%"
  goto :trim_slash
)

set "FAILED=0"
set "TMP_BODY=%TEMP%\kamhajmkon_worker_body.tmp"
set "TMP_HDR=%TEMP%\kamhajmkon_worker_hdr.tmp"

echo Testing URL: %WORKER_URL%
echo Allowed Origin: %ALLOWED_ORIGIN%
echo.

echo [Test 1/4] GET /api/health
set "CODE="
for /f %%C in ('curl.exe -sS -o "%TMP_BODY%" -D "%TMP_HDR%" -w "%%{http_code}" -H "Origin: %ALLOWED_ORIGIN%" "%WORKER_URL%/api/health"') do set "CODE=%%C"
echo   HTTP Status: %CODE%
type "%TMP_BODY%"
echo.
if not "%CODE%"=="200" (
  echo   [FAIL] Expected HTTP 200.
  set "FAILED=1"
) else (
  findstr /i /c:"access-control-allow-origin: %ALLOWED_ORIGIN%" "%TMP_HDR%" >nul 2>&1
  if errorlevel 1 (
    echo   [FAIL] Missing Access-Control-Allow-Origin header for %ALLOWED_ORIGIN%
    set "FAILED=1"
  ) else (
    echo   [PASS] /api/health returned 200 with exact CORS header.
  )
)

echo.
echo [Test 2/4] OPTIONS /api/eitaa/auth (allowed origin)
set "CODE="
for /f %%C in ('curl.exe -sS -o "%TMP_BODY%" -D "%TMP_HDR%" -w "%%{http_code}" -X OPTIONS -H "Origin: %ALLOWED_ORIGIN%" -H "Access-Control-Request-Method: POST" "%WORKER_URL%/api/eitaa/auth"') do set "CODE=%%C"
echo   HTTP Status: %CODE%
if not "%CODE%"=="204" (
  echo   [FAIL] Expected HTTP 204.
  set "FAILED=1"
) else (
  findstr /i /c:"access-control-allow-origin: %ALLOWED_ORIGIN%" "%TMP_HDR%" >nul 2>&1
  if errorlevel 1 (
    echo   [FAIL] Missing Access-Control-Allow-Origin on preflight.
    set "FAILED=1"
  ) else (
    echo   [PASS] Preflight allowed cleanly.
  )
)

echo.
echo [Test 3/4] OPTIONS /api/eitaa/auth (disallowed origin)
set "CODE="
for /f %%C in ('curl.exe -sS -o "%TMP_BODY%" -D "%TMP_HDR%" -w "%%{http_code}" -X OPTIONS -H "Origin: %BLOCKED_ORIGIN%" "%WORKER_URL%/api/eitaa/auth"') do set "CODE=%%C"
echo   HTTP Status: %CODE%
if not "%CODE%"=="403" (
  echo   [FAIL] Expected HTTP 403 for disallowed origin.
  set "FAILED=1"
) else (
  echo   [PASS] Disallowed origin blocked with 403.
)

echo.
echo [Test 4/4] POST /api/eitaa/auth (invalid initData)
set "CODE="
for /f %%C in ('curl.exe -sS -o "%TMP_BODY%" -D "%TMP_HDR%" -w "%%{http_code}" -X POST -H "Origin: %ALLOWED_ORIGIN%" -H "Content-Type: application/json" --data "{\"initData\":\"invalid\"}" "%WORKER_URL%/api/eitaa/auth"') do set "CODE=%%C"
echo   HTTP Status: %CODE%
type "%TMP_BODY%"
echo.
if "%CODE%"=="401" (
  echo   [PASS] Invalid initData rejected with HTTP 401.
) else if "%CODE%"=="503" (
  echo   [WARN] Returned 503 missing_bot_token. Set EITAA_BOT_TOKEN secret and re-test.
  set "FAILED=1"
) else (
  echo   [FAIL] Expected HTTP 401 (or 503 if token not set yet).
  set "FAILED=1"
)

if exist "%TMP_BODY%" del /q "%TMP_BODY%" >nul 2>&1
if exist "%TMP_HDR%" del /q "%TMP_HDR%" >nul 2>&1

echo.
if "%FAILED%"=="1" (
  echo [RESULT] One or more checks failed. Inspect output above.
  pause
  exit /b 1
)

echo ================================================================
echo  [SUCCESS] All Worker API & CORS checks passed!
echo  Next step: set VITE_API_BASE_URL in GitHub Actions Variables:
echo    %WORKER_URL%
echo ================================================================
pause
exit /b 0

:fail
echo.
echo [STOPPED] Worker test aborted.
pause
exit /b 1
