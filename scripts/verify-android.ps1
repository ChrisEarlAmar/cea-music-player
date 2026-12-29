# Builds and tests the Android app on Windows and writes build-logs\verify.log.
# Run from anywhere:  powershell -ExecutionPolicy Bypass -File scripts\verify-android.ps1
# It does not install on a device, sign for release, or publish anything.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
New-Item -ItemType Directory -Force build-logs | Out-Null
$log = Join-Path $root 'build-logs\verify.log'
"CEA verify $(Get-Date -Format o)" | Set-Content $log

function Step($name, [scriptblock]$command) {
    "`n=== $name ===" | Tee-Object -FilePath $log -Append
    & $command 2>&1 | ForEach-Object { "$_" } | Tee-Object -FilePath $log -Append
    if ($LASTEXITCODE -ne 0) {
        "FAILED: $name (exit $LASTEXITCODE)" | Tee-Object -FilePath $log -Append
        exit 1
    }
}

if (-not $env:JAVA_HOME) {
    $jbr = 'C:\Program Files\Android\Android Studio\jbr'
    if (Test-Path $jbr) { $env:JAVA_HOME = $jbr }
}
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
"JAVA_HOME=$env:JAVA_HOME`nANDROID_HOME=$env:ANDROID_HOME" | Tee-Object -FilePath $log -Append

Step 'node version' { node -e "console.log(process.version); if (+process.versions.node.split('.')[0] < 24) { console.error('Node 24 or newer is required by Capacitor 9'); process.exit(1) }" }
Step 'java version' { & "$env:JAVA_HOME\bin\java.exe" -version }
Step 'npm ci' { npm ci }
Step 'typecheck' { npm run typecheck }
Step 'lint' { npm run lint }
Step 'unit tests' { npm test }
Step 'web build and sync' { npm run sync }
Set-Location (Join-Path $root 'android')
Step 'gradle unit tests' { .\gradlew.bat --console=plain :app:testDebugUnitTest }
Step 'assemble debug' { .\gradlew.bat --console=plain :app:assembleDebug }
Step 'assemble release (unsigned)' { .\gradlew.bat --console=plain :app:assembleRelease }
"`nALL STEPS PASSED" | Tee-Object -FilePath $log -Append
