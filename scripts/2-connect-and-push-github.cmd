@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul

set "REPO_URL=https://github.com/itsamirata/KamHajmKon.git"
set "BRANCH=main"

for %%I in ("%~dp0..") do set "PROJECT_ROOT=%%~fI"
cd /d "%PROJECT_ROOT%" || goto :fail

echo ================================================================
echo  KamHajmKon - Step 2: Connect and Push to GitHub
echo  Target Repo: %REPO_URL%
echo  Project Root: "%PROJECT_ROOT%"
echo ================================================================
echo.

where git >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Git is not installed or not in PATH.
  echo Install Git for Windows from https://git-scm.com/download/win
  goto :fail
)

if not exist "%PROJECT_ROOT%\.gitignore" (
  echo [ERROR] .gitignore is missing! Aborting to prevent leaking secrets.
  goto :fail
)

findstr /b /c:".env" "%PROJECT_ROOT%\.gitignore" >nul 2>&1
if errorlevel 1 (
  echo [ERROR] .env is not listed in .gitignore! Aborting.
  goto :fail
)

findstr /b /c:".dev.vars" "%PROJECT_ROOT%\.gitignore" >nul 2>&1
if errorlevel 1 (
  echo [ERROR] .dev.vars is not listed in .gitignore! Aborting.
  goto :fail
)

if not exist "%PROJECT_ROOT%\.git" (
  echo [1/5] Initializing Git repository on branch %BRANCH%...
  git init -b %BRANCH%
  if errorlevel 1 (
    git init
    if errorlevel 1 goto :fail
    git checkout -b %BRANCH%
    if errorlevel 1 goto :fail
  )
) else (
  echo [1/5] Existing Git repository detected.
)

echo [2/5] Checking git remote "origin"...
set "CURRENT_ORIGIN="
for /f "delims=" %%R in ('git remote get-url origin 2^>nul') do set "CURRENT_ORIGIN=%%R"

if "%CURRENT_ORIGIN%"=="" (
  echo   Setting origin to %REPO_URL%
  git remote add origin "%REPO_URL%"
  if errorlevel 1 goto :fail
) else (
  echo   Current origin: %CURRENT_ORIGIN%
  if /i not "%CURRENT_ORIGIN%"=="%REPO_URL%" (
    set /p "UPDATE_ORIGIN=Update origin to %REPO_URL%? [y/N]: "
    if /i "!UPDATE_ORIGIN!"=="y" (
      git remote set-url origin "%REPO_URL%"
      if errorlevel 1 goto :fail
    )
  )
)

echo.
echo [3/5] Staging files and scanning for accidental secrets...
git add -A
if errorlevel 1 goto :fail

set "SECRET_LEAK=0"
for /f "tokens=*" %%F in ('git diff --cached --name-only') do (
  set "ITEM=%%F"
  echo !ITEM! | findstr /r /i "^.*\.env$ ^.*\.env\.local$ ^.*\.dev\.vars$ ^worker/\.dev\.vars$ ^.*\.pem$ ^.*\.key$ ^.*\.zip$" >nul
  if not errorlevel 1 (
    echo   [BLOCKED SECRET/ARCHIVE FILE] !ITEM!
    git reset HEAD -- "!ITEM!" >nul 2>&1
    set "SECRET_LEAK=1"
  )
)

if "%SECRET_LEAK%"=="1" (
  echo [ERROR] Sensitive or archive files were detected and unstaged.
  echo Remove or ignore them before pushing.
  goto :fail
)

echo.
echo [4/5] Checking staged changes...
git diff --cached --quiet
if errorlevel 1 (
  set "COMMIT_MSG=Prepare KamHajmKon for GitHub Pages and Cloudflare Workers"
  set /p "USER_MSG=Commit message [!COMMIT_MSG!]: "
  if not "!USER_MSG!"=="" set "COMMIT_MSG=!USER_MSG!"
  git commit -m "!COMMIT_MSG!"
  if errorlevel 1 (
    echo [ERROR] git commit failed. Ensure git user.name and user.email are configured:
    echo   git config --global user.name "Your Name"
    echo   git config --global user.email "you@example.com"
    goto :fail
  )
) else (
  echo   No new changes to commit.
)

echo.
echo [5/5] Pushing branch %BRANCH% to origin...
echo   (Use Git Credential Manager / browser login or SSH. Never paste tokens into the URL.)
git push -u origin %BRANCH%
if errorlevel 1 (
  echo [ERROR] git push failed. Verify repository access and sign in via Git Credential Manager.
  goto :fail
)

echo.
echo ================================================================
echo  [SUCCESS] Repository pushed to %REPO_URL%
echo  Next step: run scripts\3-deploy-worker.cmd
echo ================================================================
pause
exit /b 0

:fail
echo.
echo [STOPPED] GitHub push failed. Review the error above and retry.
pause
exit /b 1
