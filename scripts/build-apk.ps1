# Called by build-apk.bat. Paths are relative to the script, not the caller's cwd.
[CmdletBinding()]
param(
    [switch]$NoPause,
    [switch]$NoOpen,
    [string]$NodeDirectory
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$projectRoot = Split-Path -Parent $PSScriptRoot
$outputDirectory = Join-Path $projectRoot 'outputs'
$statusPath = Join-Path $outputDirectory 'build-status.txt'
$transcriptStarted = $false
$buildExitCode = 1

function Get-Sha256 {
    param([string]$FilePath)
    # Use .NET directly so hashing also works in Windows PowerShell sessions
    # where the Get-FileHash function has not been imported into this scope.
    $stream = [IO.File]::OpenRead($FilePath)
    $hasher = [Security.Cryptography.SHA256]::Create()
    try {
        return [BitConverter]::ToString($hasher.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
    }
    finally {
        $hasher.Dispose()
        $stream.Dispose()
    }
}

function Invoke-BuildCommand {
    param([string]$Label, [string]$FilePath, [string[]]$CommandArguments)

    if (-not (Test-Path -LiteralPath $FilePath -PathType Leaf)) {
        throw "Build tool not found: $FilePath"
    }
    Write-Host "`n--- $Label ---" -ForegroundColor Cyan
    # Windows PowerShell treats native stderr as ErrorRecords. Native tools such
    # as Gradle can write warnings there while still returning exit code zero.
    $previousPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $global:LASTEXITCODE = -1
        & $FilePath @CommandArguments 2>&1 | ForEach-Object { Write-Host ([string]$_) }
        $commandExitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previousPreference
    }
    if ($commandExitCode -ne 0) {
        throw "$Label failed with exit code $commandExitCode."
    }
}

function Test-NodeDirectory {
    param([string]$Directory)
    if (-not $Directory) { return $false }
    $nodePath = Join-Path $Directory 'node.exe'
    if (-not (Test-Path -LiteralPath $nodePath)) { return $false }
    if (-not (Test-Path -LiteralPath (Join-Path $Directory 'npm.cmd'))) { return $false }
    $versionText = & $nodePath --version
    if ($LASTEXITCODE -ne 0) { return $false }
    return $versionText -match '^v(\d+)\.' -and [int]$Matches[1] -ge 24
}

function Resolve-NodeDirectory {
    if ($NodeDirectory) {
        if (-not (Test-NodeDirectory $NodeDirectory)) {
            throw '-NodeDirectory must contain Node 24 or newer and npm.cmd.'
        }
        return (Resolve-Path -LiteralPath $NodeDirectory).Path
    }

    $installedNode = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($installedNode) {
        $installedDirectory = Split-Path -Parent $installedNode.Source
        if (Test-NodeDirectory $installedDirectory) { return $installedDirectory }
    }

    # Use the version already verified with this project. Keep it local rather
    # than replacing the user's global Node installation or modifying system PATH.
    $portableVersion = 'v24.24.0'
    $toolsDirectory = Join-Path $projectRoot '.build-tools'
    $portableName = "node-$portableVersion-win-x64"
    $portableDirectory = Join-Path $toolsDirectory $portableName
    if (Test-NodeDirectory $portableDirectory) { return $portableDirectory }

    if (-not [Environment]::Is64BitOperatingSystem) {
        throw 'The portable Node fallback requires 64-bit Windows. Install compatible Node manually.'
    }
    New-Item -ItemType Directory -Force -Path $toolsDirectory | Out-Null
    $archiveName = "$portableName.zip"
    $archivePath = Join-Path $toolsDirectory $archiveName
    $baseUrl = "https://nodejs.org/dist/$portableVersion"
    Write-Host "Preparing portable Node $portableVersion in .build-tools (first build only)..."
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $checksums = (Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/SHASUMS256.txt").Content
    if ($checksums -is [byte[]]) { $checksums = [Text.Encoding]::UTF8.GetString($checksums) }
    $checksumLine = @($checksums -split "`n" | Where-Object {
        $_.Trim() -match ('\s+' + [regex]::Escape($archiveName) + '$')
    })
    if ($checksumLine.Count -ne 1) { throw 'Could not identify the official Node archive checksum.' }
    $expectedHash = ($checksumLine[0].Trim() -split '\s+')[0]
    if (-not (Test-Path -LiteralPath $archivePath) -or (Get-Sha256 $archivePath) -ine $expectedHash) {
        Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/$archiveName" -OutFile $archivePath
    }
    $actualHash = Get-Sha256 $archivePath
    if ($actualHash -ine $expectedHash) { throw 'Portable Node archive checksum verification failed.' }
    Expand-Archive -LiteralPath $archivePath -DestinationPath $toolsDirectory -Force
    if (-not (Test-NodeDirectory $portableDirectory)) { throw 'Portable Node installation did not validate.' }
    return $portableDirectory
}

function Resolve-JavaHome {
    $candidates = @(
        $env:JAVA_HOME,
        (Join-Path $env:ProgramFiles 'Android\Android Studio\jbr'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Android Studio\jbr')
    )
    $installedJava = Get-Command java.exe -ErrorAction SilentlyContinue
    if ($installedJava) { $candidates += Split-Path -Parent (Split-Path -Parent $installedJava.Source) }
    foreach ($candidate in $candidates) {
        if (-not $candidate) { continue }
        $javaPath = Join-Path $candidate 'bin\java.exe'
        if (-not (Test-Path -LiteralPath $javaPath)) { continue }
        $previousPreference = $ErrorActionPreference
        try {
            $ErrorActionPreference = 'Continue'
            $versionText = (& $javaPath -version 2>&1 | Out-String)
            $versionExitCode = $LASTEXITCODE
        }
        finally { $ErrorActionPreference = $previousPreference }
        if ($versionExitCode -eq 0 -and $versionText -match 'version\s+"(?:1\.)?(\d+)') {
            if ([int]$Matches[1] -ge 21) { return $candidate }
        }
    }
    throw 'Java 21 or newer was not found. Install Android Studio or set JAVA_HOME to a compatible JDK.'
}

function Resolve-AndroidSdk {
    foreach ($candidate in @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, (Join-Path $env:LOCALAPPDATA 'Android\Sdk'))) {
        if ($candidate -and (Test-Path -LiteralPath (Join-Path $candidate 'platforms'))) { return $candidate }
    }
    throw 'Android SDK not found. Install it in Android Studio or set ANDROID_HOME to its directory.'
}

try {
    New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null
    Start-Transcript -LiteralPath (Join-Path $outputDirectory 'build.log') -Force | Out-Null
    $transcriptStarted = $true
    "BUILDING $(Get-Date -Format o)`r`nAn existing APK remains from the last successful build until this build succeeds." |
        Set-Content -LiteralPath $statusPath -Encoding UTF8
    Set-Location -LiteralPath $projectRoot
    Write-Host "CEA Music Player - debug APK build`nProject: $projectRoot"

    $selectedNodeDirectory = Resolve-NodeDirectory
    $env:JAVA_HOME = Resolve-JavaHome
    $env:ANDROID_HOME = Resolve-AndroidSdk
    $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
    $env:Path = "$selectedNodeDirectory;$env:JAVA_HOME\bin;$env:Path"
    Write-Host "Node: $selectedNodeDirectory`nJava: $env:JAVA_HOME`nAndroid SDK: $env:ANDROID_HOME"
    $npmPath = Join-Path $selectedNodeDirectory 'npm.cmd'

    Invoke-BuildCommand 'Install locked dependencies' $npmPath @('ci', '--no-fund', '--no-audit')
    Invoke-BuildCommand 'Lint' $npmPath @('run', 'lint')
    Invoke-BuildCommand 'JavaScript tests' $npmPath @('test')
    Invoke-BuildCommand 'Build current web app and sync Android' $npmPath @('run', 'sync')

    Set-Location -LiteralPath (Join-Path $projectRoot 'android')
    Invoke-BuildCommand 'Android tests and debug APK' (Join-Path (Get-Location).Path 'gradlew.bat') @(
        '--console=plain', ':app:testDebugUnitTest', ':app:assembleDebug'
    )
    Set-Location -LiteralPath $projectRoot
    $sourceApk = Join-Path $projectRoot 'android\app\build\outputs\apk\debug\app-debug.apk'
    if (-not (Test-Path -LiteralPath $sourceApk)) { throw 'Gradle returned successfully but the expected debug APK is missing.' }

    $buildToolsRoot = Join-Path $env:ANDROID_HOME 'build-tools'
    $buildTools = Get-ChildItem -LiteralPath $buildToolsRoot -Directory | Where-Object {
        $_.Name -match '^\d+\.\d+\.\d+$' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'apksigner.bat'))
    } | Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
    if (-not $buildTools) { throw 'Android Build Tools with apksigner were not found.' }
    Invoke-BuildCommand 'Verify APK signature' (Join-Path $buildTools.FullName 'apksigner.bat') @('verify', '--verbose', $sourceApk)
    Invoke-BuildCommand 'Verify APK / 16 KB library alignment' (Join-Path $buildTools.FullName 'zipalign.exe') @('-c', '-P', '16', '4', $sourceApk)

    $exportApk = Join-Path $outputDirectory 'CEA-Music-Player-debug.apk'
    $stagedApk = Join-Path $outputDirectory 'CEA-Music-Player-debug.apk.partial'
    Copy-Item -LiteralPath $sourceApk -Destination $stagedApk -Force
    $sourceHash = Get-Sha256 $sourceApk
    if ((Get-Sha256 $stagedApk) -ine $sourceHash) {
        throw 'The exported copy did not match the built APK. The previous successful APK was retained.'
    }
    Move-Item -LiteralPath $stagedApk -Destination $exportApk -Force
    "$sourceHash  CEA-Music-Player-debug.apk" |
        Set-Content -LiteralPath "$exportApk.sha256" -Encoding ascii
    "SUCCESS $(Get-Date -Format o)`r`nAPK: $exportApk`r`nSHA-256: $sourceHash`r`nDebug-signed build; full device acceptance is separate." |
        Set-Content -LiteralPath $statusPath -Encoding UTF8
    $buildExitCode = 0
    Write-Host "`nBUILD SUCCEEDED`nAPK saved to: $exportApk`nSHA-256: $sourceHash" -ForegroundColor Green
    if (-not $NoOpen) {
        try { Invoke-Item -LiteralPath $outputDirectory }
        catch { Write-Warning "APK is ready, but Explorer could not open: $($_.Exception.Message)" }
    }
}
catch {
    Write-Host "`nBUILD FAILED: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host 'No new APK was exported. Any existing APK is from the previous successful build.'
    if (Test-Path -LiteralPath $outputDirectory) {
        "FAILED $(Get-Date -Format o)`r`n$($_.Exception.Message)`r`nAny existing APK is from the previous successful build. See build.log." |
            Set-Content -LiteralPath $statusPath -Encoding UTF8
    }
}
finally {
    if ($transcriptStarted) { Stop-Transcript | Out-Null }
    if (-not $NoPause -and -not $env:CI) { [void](Read-Host 'Press Enter to close') }
}

exit $buildExitCode
