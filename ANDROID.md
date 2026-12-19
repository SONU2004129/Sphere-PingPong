# Sphere PingPong on Android

Edit the root web files. Capacitor uses the six files copied into `www/` by
`npm run build:web`. The Android activity lives under `android/app/src/main/`.
The Kotlin file in the project root is a separate reference.

## Windows debug build

Use Node 22, JDK 21 and Android SDK 36. In PowerShell from the project root,
set the paths for the current session and run the build.

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
npm.cmd ci
npm.cmd run apk:debug
```

The debug APK is at `android/app/build/outputs/apk/debug/app-debug.apk`.
For Android Studio, run `npm.cmd run cap:sync`, open the `android` directory
and select JDK 21 as the Gradle JDK. Sync after changes to the web files.

## Offline play

The APK includes the game files. For browser installation, serve the contents
of `www/` over HTTPS or localhost and open the game once while online.
After the service worker finishes installing, both CPU modes work offline.
Online matches need network access. Fonts fall back to system fonts offline.
