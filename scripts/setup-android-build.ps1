# Pin Infacts Android builds to Temurin JDK 17 (Android Studio JBR is Java 25).
# Run once after clone / if Studio builds fail with Java/Kotlin errors:
#   powershell -ExecutionPolicy Bypass -File "D:\Repute Media Group\Applications\INFACTS\V-1.0\scripts\setup-android-build.ps1"

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$jdk = Join-Path $root ".tools\jdk-17.0.16+8"
if (-not (Test-Path (Join-Path $jdk "bin\java.exe"))) {
  throw "JDK 17 missing at $jdk — restore .tools/jdk-17.0.16+8 or reinstall Temurin 17."
}

$jdkHomeProp = ($jdk -replace '\\', '/')
flutter config --jdk-dir="$jdk" | Out-Null
$env:JAVA_HOME = $jdk
$env:PUB_CACHE = Join-Path $root ".pub-cache"
New-Item -ItemType Directory -Force -Path $env:PUB_CACHE | Out-Null

foreach ($app in @("reader", "reporter")) {
  $gp = Join-Path $root "apps\$app\android\gradle.properties"
  $txt = Get-Content $gp -Raw
  if ($txt -match 'org\.gradle\.java\.home=') {
    $txt = $txt -replace 'org\.gradle\.java\.home=.*', "org.gradle.java.home=$jdkHomeProp"
  } else {
    $txt = $txt.TrimEnd() + "`r`norg.gradle.java.home=$jdkHomeProp`r`n"
  }
  if ($txt -notmatch 'kotlin\.incremental=false') {
    $txt += "kotlin.incremental=false`r`nkotlin.incremental.android=false`r`n"
  }
  Set-Content -Path $gp -Value $txt.TrimEnd() -Encoding UTF8
  Add-Content -Path $gp -Value ""
  Write-Host "OK gradle JDK 17 -> $app"
}

Write-Host ""
Write-Host "Android Studio: File > Settings > Build > Build Tools > Gradle"
Write-Host "  Gradle JDK = $jdk"
Write-Host "Then Sync Project. Signing needs apps/*/android/key.properties + .jks"
Write-Host "  Create keys: scripts\create-upload-keystores.ps1"
Write-Host "  Or build: flutter build apk --release (from apps/reader or apps/reporter)"
