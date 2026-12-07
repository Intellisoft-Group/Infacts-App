# Create your own Play upload signing keys for Infacts Reader + Reporter.
# Run in PowerShell from anywhere:
#   powershell -ExecutionPolicy Bypass -File "D:\Repute Media Group\Applications\INFACTS\V-1.0\scripts\create-upload-keystores.ps1"
#
# What you get (local only — never commit):
#   apps/reader/android/infacts-reader-upload.jks   + key.properties
#   apps/reporter/android/infacts-reporter-upload.jks + key.properties
#
# Back up both .jks files and your passwords. Losing them means you cannot
# update the same Play app listing later.

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path (Join-Path $root "apps\reader"))) {
  throw "Could not find apps\reader under $root"
}

$keytool = "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe"
if (-not (Test-Path $keytool)) {
  $jdk17 = Get-ChildItem (Join-Path $root ".tools") -Directory -Filter "jdk-17*" -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($jdk17) { $keytool = Join-Path $jdk17.FullName "bin\keytool.exe" }
}
if (-not (Test-Path $keytool)) { $keytool = "keytool" }

Write-Host ""
Write-Host "Infacts upload keystores"
Write-Host "------------------------"
Write-Host "You will create TWO separate keys:"
Write-Host "  1) Reader   → package com.infacts.reader"
Write-Host "  2) Reporter → package com.infacts.reporter"
Write-Host ""
Write-Host "Use passwords you will remember. Write them down offline."
Write-Host ""

function New-AppKeystore {
  param(
    [Parameter(Mandatory)] [string] $AppLabel,
    [Parameter(Mandatory)] [string] $AndroidDir,
    [Parameter(Mandatory)] [string] $JksName,
    [Parameter(Mandatory)] [string] $DefaultAlias
  )

  Write-Host ""
  Write-Host "=== $AppLabel ===" -ForegroundColor Cyan
  $alias = Read-Host "Key alias [$DefaultAlias]"
  if ([string]::IsNullOrWhiteSpace($alias)) { $alias = $DefaultAlias }

  $storePass = Read-Host "Keystore password (storePassword)" -AsSecureString
  $keyPass = Read-Host "Key password (keyPassword, often same as store)" -AsSecureString
  $storePassPlain = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($storePass))
  $keyPassPlain = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($keyPass))

  if ([string]::IsNullOrWhiteSpace($storePassPlain) -or [string]::IsNullOrWhiteSpace($keyPassPlain)) {
    throw "Passwords cannot be empty for $AppLabel."
  }

  Write-Host "Certificate identity (shown in Play Console / apksigner):"
  $cn = Read-Host "  CN (your name / company) [Infacts]"
  if ([string]::IsNullOrWhiteSpace($cn)) { $cn = "Infacts" }
  $ou = Read-Host "  OU (team) [Mobile]"
  if ([string]::IsNullOrWhiteSpace($ou)) { $ou = "Mobile" }
  $o = Read-Host "  O (organization) [Repute Media Group]"
  if ([string]::IsNullOrWhiteSpace($o)) { $o = "Repute Media Group" }
  $l = Read-Host "  L (city) [Hyderabad]"
  if ([string]::IsNullOrWhiteSpace($l)) { $l = "Hyderabad" }
  $st = Read-Host "  ST (state) [Telangana]"
  if ([string]::IsNullOrWhiteSpace($st)) { $st = "Telangana" }
  $c = Read-Host "  C (country code) [IN]"
  if ([string]::IsNullOrWhiteSpace($c)) { $c = "IN" }
  $dname = "CN=$cn, OU=$ou, O=$o, L=$l, ST=$st, C=$c"

  New-Item -ItemType Directory -Force -Path $AndroidDir | Out-Null
  $jks = Join-Path $AndroidDir $JksName
  if (Test-Path $jks) {
    $overwrite = Read-Host "  $JksName already exists. Overwrite? (y/N)"
    if ($overwrite -ne "y" -and $overwrite -ne "Y") {
      Write-Host "  Skipped $AppLabel."
      return
    }
    Remove-Item -Force $jks
  }

  & $keytool -genkeypair -v -storetype PKCS12 -keyalg RSA -keysize 2048 -validity 10000 `
    -keystore $jks -alias $alias `
    -storepass $storePassPlain -keypass $keyPassPlain `
    -dname $dname
  if ($LASTEXITCODE -ne 0) { throw "keytool failed for $AppLabel" }

  $props = Join-Path $AndroidDir "key.properties"
  @"
storePassword=$storePassPlain
keyPassword=$keyPassPlain
keyAlias=$alias
storeFile=$JksName
"@ | Set-Content -Path $props -Encoding ASCII

  Write-Host "  Created: $jks"
  Write-Host "  Created: $props"
  Write-Host "  Alias:   $alias"
}

New-AppKeystore `
  -AppLabel "Reader (com.infacts.reader)" `
  -AndroidDir (Join-Path $root "apps\reader\android") `
  -JksName "infacts-reader-upload.jks" `
  -DefaultAlias "infacts-reader"

New-AppKeystore `
  -AppLabel "Reporter (com.infacts.reporter)" `
  -AndroidDir (Join-Path $root "apps\reporter\android") `
  -JksName "infacts-reporter-upload.jks" `
  -DefaultAlias "infacts-reporter"

Write-Host ""
Write-Host "Done. Keep both .jks files + passwords safe (password manager / offline backup)."
Write-Host "Then rebuild:"
Write-Host '  cd apps\reader;   flutter build apk --release'
Write-Host '  cd apps\reporter; flutter build apk --release'
Write-Host ""
