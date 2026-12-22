[CmdletBinding()]
param(
  [switch]$Emulator
)

$ErrorActionPreference = "Stop"
$mobileDirectory = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$androidDirectory = Join-Path $mobileDirectory "android"
$gradleWrapper = Join-Path $androidDirectory "gradlew.bat"

Push-Location $mobileDirectory
try {
  if (-not (Test-Path -LiteralPath $androidDirectory)) {
    & npx.cmd expo prebuild --platform android
    if ($LASTEXITCODE -ne 0) {
      throw "Expo prebuild failed with exit code $LASTEXITCODE."
    }
  }

  if (-not (Test-Path -LiteralPath $gradleWrapper)) {
    throw "Android Gradle wrapper was not generated at $gradleWrapper."
  }

  $localProperties = Join-Path $androidDirectory "local.properties"
  if (-not $env:ANDROID_HOME -and -not $env:ANDROID_SDK_ROOT -and -not (Test-Path -LiteralPath $localProperties)) {
    $defaultSdkPath = Join-Path $env:LOCALAPPDATA "Android\Sdk"
    if (Test-Path -LiteralPath $defaultSdkPath) {
      $env:ANDROID_HOME = $defaultSdkPath
    }
  }

  $initScriptPath = Join-Path ([IO.Path]::GetTempPath()) ("lnfs-android-{0}.gradle" -f [guid]::NewGuid().ToString("N"))
  $initScript = @'
gradle.beforeProject { proj ->
    if (proj.gradle.parent != null) {
        return
    }

    def configureAndroid = {
        def androidComponents = proj.extensions.findByName('androidComponents')
        if (androidComponents != null) {
            androidComponents.finalizeDsl { ext ->
                def cmakeOptions = ext?.externalNativeBuild?.cmake
                if (cmakeOptions != null) {
                    def projectHash = Integer.toHexString(proj.projectDir.absolutePath.toLowerCase().hashCode())
                    cmakeOptions.buildStagingDirectory = new File(new File(System.getProperty('java.io.tmpdir'), 'c'), projectHash)
                }

                def cmakeArguments = ext?.defaultConfig?.externalNativeBuild?.cmake?.arguments
                if (cmakeArguments != null && !cmakeArguments.contains('-DCMAKE_OBJECT_PATH_MAX=250')) {
                    cmakeArguments.add('-DCMAKE_OBJECT_PATH_MAX=250')
                }
            }
        }
    }

    proj.pluginManager.withPlugin('com.android.application', configureAndroid)
    proj.pluginManager.withPlugin('com.android.library', configureAndroid)
}
'@

  $utf8WithoutBom = [System.Text.UTF8Encoding]::new($false)
  [IO.File]::WriteAllText($initScriptPath, $initScript, $utf8WithoutBom)

  try {
    $gradleArguments = @("--init-script", $initScriptPath, "assembleDebug")
    if ($Emulator) {
      $gradleArguments += "-PreactNativeArchitectures=x86_64"
    }

    Push-Location $androidDirectory
    try {
      & $gradleWrapper @gradleArguments
      if ($LASTEXITCODE -ne 0) {
        throw "Android build failed with exit code $LASTEXITCODE."
      }
    } finally {
      Pop-Location
    }
  } finally {
    Remove-Item -LiteralPath $initScriptPath -Force -ErrorAction SilentlyContinue
  }
} finally {
  Pop-Location
}
