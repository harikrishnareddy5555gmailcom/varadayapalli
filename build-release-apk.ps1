Write-Host "=== Building Varadayapalli Village Production APK ===" -ForegroundColor Cyan

$projectDir = "C:\Users\DELL\Desktop\village-connect-hub-0597b2e2"
$androidDir = "$projectDir\android"
$appGradle = "$androidDir\app\build.gradle"
$desktopApk = "C:\Users\DELL\Desktop\Varadayapalli_Village.apk"
$desktopApkSpaced = "C:\Users\DELL\Desktop\Varadayapalli Village.apk"
$buildTools = "$env:LOCALAPPDATA\Android\Sdk\build-tools\35.0.0"

# 1. Increment versionCode automatically
$content = Get-Content $appGradle -Raw
if ($content -match 'versionCode\s+(\d+)') {
    $currentCode = [int]$matches[1]
    $newCode = $currentCode + 1
    $content = $content -replace "versionCode\s+\d+", "versionCode $newCode"
    if ($content -match 'versionName\s+"(\d+\.\d+)\.\d+"') {
        $base = $matches[1]
        $content = $content -replace 'versionName\s+"[^"]+"', "versionName `"$base.$newCode`""
    }
    [System.IO.File]::WriteAllText($appGradle, $content, [System.Text.UTF8Encoding]::new($false))
    Write-Host "Incremented versionCode to $newCode" -ForegroundColor Green
}

# 2. Compile web assets & Sync to Android
Set-Location $projectDir
Write-Host "Compiling web assets (npm run build)..." -ForegroundColor Yellow
& npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Error "Web build failed!"
    exit 1
}

Write-Host "Syncing web assets to Android..." -ForegroundColor Yellow
& npx cap sync android
if ($LASTEXITCODE -ne 0) {
    Write-Error "Capacitor sync failed!"
    exit 1
}

# 3. Assemble Release
Set-Location $androidDir
Write-Host "Compiling Release APK..." -ForegroundColor Yellow
& .\gradlew.bat assembleRelease
if ($LASTEXITCODE -ne 0) {
    Write-Error "Gradle build failed!"
    exit 1
}

# 4. Clean META-INF unsigned files
$rawApk = "$androidDir\app\build\outputs\apk\release\Varadayapalli_Village.apk"
$workApk = "$androidDir\app\build\outputs\apk\release\work.apk"
$alignedApk = "$androidDir\app\build\outputs\apk\release\aligned.apk"

Copy-Item $rawApk $workApk -Force

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$zip = [System.IO.Compression.ZipFile]::Open($workApk, [System.IO.Compression.ZipArchiveMode]::Update)
$toRemove = @($zip.Entries | Where-Object { $_.FullName.StartsWith("META-INF/") })
foreach ($entry in $toRemove) {
    $entry.Delete()
}
$zip.Dispose()

# 5. Zipalign (4-byte & 16KB boundary alignment)
Write-Host "Zipaligning APK..." -ForegroundColor Yellow
& "$buildTools\zipalign.exe" -f -p 4 $workApk $alignedApk
Remove-Item $workApk -Force

# 6. Sign with v1, v2, v3 schemes
Write-Host "Signing APK with release.keystore (v1, v2, v3)..." -ForegroundColor Yellow

$storePass = $env:RELEASE_STORE_PASSWORD
$keyPass = $env:RELEASE_KEY_PASSWORD
$localProps = "$androidDir\local.properties"

if ((-not $storePass -or -not $keyPass) -and (Test-Path $localProps)) {
    Get-Content $localProps | ForEach-Object {
        $trimmed = $_.Trim()
        if ($trimmed -match '^RELEASE_STORE_PASSWORD\s*=\s*(.+)$') {
            if (-not $storePass) { $storePass = $matches[1].Trim() }
        }
        if ($trimmed -match '^RELEASE_KEY_PASSWORD\s*=\s*(.+)$') {
            if (-not $keyPass) { $keyPass = $matches[1].Trim() }
        }
    }
}

if (-not $storePass -or -not $keyPass) {
    Write-Error "Release keystore password not found in environment or android/local.properties!"
    exit 1
}

& "$buildTools\apksigner.bat" sign --ks "$androidDir\release.keystore" --ks-pass "pass:$storePass" --key-pass "pass:$keyPass" --ks-key-alias village --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true $alignedApk

# 7. Copy to Desktop
Copy-Item $alignedApk $desktopApk -Force
Copy-Item $alignedApk $desktopApkSpaced -Force
Copy-Item $alignedApk $rawApk -Force
Remove-Item $alignedApk -Force

# 8. Verify final signature
Write-Host "`n=== Verification Results ===" -ForegroundColor Cyan
& "$buildTools\apksigner.bat" verify --verbose --min-sdk-version 21 $desktopApk

Write-Host "`nSUCCESS! Pristine APK ready on Desktop: $desktopApk" -ForegroundColor Green
