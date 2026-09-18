Write-Host "=== Building Varadayapalli Village Production App Bundle (AAB) ===" -ForegroundColor Cyan

$projectDir = "C:\Users\DELL\Desktop\village-connect-hub-0597b2e2"
$androidDir = "$projectDir\android"
$appGradle = "$androidDir\app\build.gradle"
$desktopAab = "C:\Users\DELL\Desktop\Varadayapalli_Village.aab"

# 1. Read current version
$content = Get-Content $appGradle -Raw
$code = "unknown"
$name = "unknown"
if ($content -match 'versionCode\s+(\d+)') {
    $code = $matches[1]
}
if ($content -match 'versionName\s+"([^"]+)"') {
    $name = $matches[1]
}
Write-Host "Building Release AAB for Version: $name (versionCode: $code)" -ForegroundColor Green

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

# 3. Bundle Release (AAB)
Set-Location $androidDir
Write-Host "Compiling Release AAB (bundleRelease)..." -ForegroundColor Yellow
& .\gradlew.bat bundleRelease
if ($LASTEXITCODE -ne 0) {
    Write-Error "Gradle bundle build failed!"
    exit 1
}

# 4. Copy to Desktop & Verify
$rawAab = "$androidDir\app\build\outputs\bundle\release\app-release.aab"
if (Test-Path $rawAab) {
    Copy-Item $rawAab $desktopAab -Force
    $size = (Get-Item $rawAab).Length / 1MB
    Write-Host "`n=== Bundle Build Complete ===" -ForegroundColor Cyan
    Write-Host ("AAB generated successfully ({0:N2} MB)" -f $size) -ForegroundColor Green
    Write-Host " - Android Output: $rawAab" -ForegroundColor Green
    Write-Host " - Desktop Copy:    $desktopAab" -ForegroundColor Green
} else {
    Write-Error "AAB output not found at expected path: $rawAab"
    exit 1
}
