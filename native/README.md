# Booklit native clients

The website, the installable web app and the two native apps are **windows onto
one account**. There is one backend, one account system, one sync queue. Nothing
here embeds a browser: these are platform UI toolkits talking HTTP to the same
routes the website uses.

| Client | Stack | Where |
| --- | --- | --- |
| Website / PWA (iOS included) | Next.js + React, installable | `src/`, `public/` |
| Android | Kotlin + Jetpack Compose | `native/android/` |
| Windows | C# + WinUI 3 (.NET 8) | `native/windows/` |

iOS ships as the **installable web app**: Safari → Share → *Add to Home Screen*.
It gets the paper launch images, the 180 px home-screen icon, full-screen
standalone display, safe-area insets and `dvh` layout. A SwiftUI client is the
next step once a Mac runner is available; nothing about the backend changes when
it arrives.

## Auth model

- Browsers use the httpOnly `booklit_session` cookie.
- Native clients call `POST /api/auth/token` (and `/api/auth/token/recover`) and
  store the returned HMAC token in the OS keystore: Android app-private
  `SharedPreferences` excluded from backups, Windows DPAPI for the current user.
- Every later request sends `Authorization: Bearer <token>`; the server accepts
  either transport from the same signing key and the same 30-day expiry.

## What the native clients can do today

Sign in · create account · reset with a recovery code · mint a new recovery code
· Today (goal, streak, honesty stamp, active book, log) · Library (list, filter,
add from the fuzzy catalog search) · log a session · Feed · sign out · switch the
server address.

Sessions written from a native client are **honest about themselves**: no live
page scan means `verified: false`, tier `none`, 740/1000 honesty and no challenge
credit — exactly what the website writes for a self-reported session. Duels and
live verification stay web-only until the camera pipeline is ported.

## First run: point the app at your server

No deployment URL is baked in. A fresh install probes the stored address; if
nothing answers it shows **No answer from <host>** with a *Fix* action, and the
address can be changed and tested from Profile → Server (Android) or the sign-in
page (Windows). Connection failures name the host instead of hiding behind a spinner.

## Type, texture and icons

- `python3 scripts/build-fonts.py` — Fraunces (display + text + italic), Instrument
  Sans and Caveat, cut to static TTFs into `res/font` and `Assets/Fonts`.
- `python3 scripts/build-textures.py` — brushed fibre, smoothed tooth and one
  composited sheet for WinUI (plus the same tiles for the website). Runs in about
  three seconds because strands are stamped along their length instead of
  evaluating noise per pixel; the resulting alpha is deliberately low (~7% peak)
  so the texture multiplies into the paper rather than reading as static.
- Icons are drawn, not imported: `InkGlyph` in `ui/components/Paper.kt` and matching
  Paths in `MainWindow.xaml`.

## Signing in from anywhere

Both apps open onto the shelf without a session. Sign-in, account creation, the
recovery-code reset and the server address live behind an entry point inside the
running app: the Windows rail button (`Sign in / create account`, then
`Account & recovery`), or the Profile tab and the strip above the tab bar on
Android. Writes — adding a book, logging a session, minting a code — open the
sign-in sheet rather than failing with a 401.

## Releases

`.github/workflows/native-apps.yml` builds the APK, the portable zip and
`Booklit-Windows-Setup.exe` (Inno Setup, per-user, `native/windows/installer/booklit.iss`).
On a `v*` tag the `release` job attaches all three to a GitHub release using
`.github/release-notes.md`.

## Build

```bash
# Android APK (debug)
cd native/android
gradle assembleDebug -PbooklitBaseUrl=https://your-deployment

# Windows (self-contained x64 folder)
dotnet publish native/windows/Booklit.Windows/Booklit.Windows.csproj \
  -c Release -r win-x64 -p:Platform=x64 -o out/windows
```

Requirements: JDK 17 + Android SDK 35 for the APK; the **.NET 8 SDK** for Windows
(`native/windows/global.json` pins it — WindowsAppSDK 1.6's MRT/PRI tasks cannot
load from SDK 9/11). `EnableMsixTooling=true` in the csproj supplies the
`dotnet`-compatible packaging tasks while `WindowsPackageType=None` keeps the app
unpackaged, so there is no MSIX to register: unzip and run the exe.

CI (`.github/workflows/native-apps.yml`) builds both on pushes to `main`, `v*`
tags and native/`src` pull requests, uploading `booklit-android-apk` (8.5 MB) and
`booklit-windows` (65 MB, self-contained). Set the repository variable
`BOOKLIT_APP_URL` to your deployment so builds point at it; both apps also let the
reader change the server address on the sign-in screen. Failed builds upload the
compiler log as `android-build-log` / `windows-build-log` and repeat the errors as
annotations.

## Icons

`python3 scripts/generate-icons.py` regenerates every raster: PWA icons, the iOS
launch images, the Windows tile/splash art and the `.ico`. One vector description
(open book + flame, three colours), 17 sizes, no drift.
