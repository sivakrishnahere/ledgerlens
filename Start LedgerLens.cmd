@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
 echo Install Node.js 22.12 or newer first.
 pause
 exit /b 1
)
if not exist dist\index.html (
 echo Run npm ci and npm run build first.
 pause
 exit /b 1
)
echo LedgerLens - local Gemini reader
echo Only send synthetic or fully redacted documents to the free API.
powershell.exe -NoProfile -Command "$k=Read-Host 'Press Enter for local only, or paste a Gemini API key (hidden)' -AsSecureString; if($k.Length -eq 0){node.exe .\gemini.mjs --local --open; exit $LASTEXITCODE}; try {$env:GEMINI_API_KEY=[System.Net.NetworkCredential]::new('', $k).Password; node.exe .\gemini.mjs --open; exit $LASTEXITCODE} finally {Remove-Item Env:GEMINI_API_KEY -ErrorAction SilentlyContinue; $k.Dispose()}"
if errorlevel 1 pause
endlocal
