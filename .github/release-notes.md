# Booklit v1.0.0 — read for real, on all four screens

The first public build: Booklit as a website, an Android app, a Windows app, and an
installable iOS web app. All four sign in through the same server, so the shelf,
streak, trust score and reading history are one record.

## Download

| Your device | Download this | Then |
| --- | --- | --- |
| **Windows 10/11 (64-bit)** | `Booklit-Windows-Setup.exe` | Double-click, follow the two-step installer. No admin rights, no runtime to install — everything is inside. |
| **Windows, no install** | `Booklit-Windows-Portable.zip` | Unzip anywhere and run `Booklit.Windows.exe`. |
| **Android 8.0+** | `Booklit-Android.apk` | Open the file and allow install from this source when Android asks. |
| **iPhone / iPad** | nothing | Open the site in Safari → Share → **Add to Home Screen**. It runs full-screen with its own icon and launch images. |
| **Any browser** | nothing | Just open the site. |

The Android APK is signed with a development key so it can be sideloaded; a Play
Store build would need your own signing key (the project is ready for it).

## New in this build

- **Sign in whenever you like.** The apps no longer open on a login wall. You can
  look around — Today, Library, Feed, Profile — and sign in, create an account or
  reset with a recovery code from inside the app at any point. Saving books and
  logging sessions asks for an account; nothing else does.
- **Native, not wrapped.** Android is Kotlin + Jetpack Compose, Windows is C# +
  WinUI 3. No embedded browser, no Electron, no Capacitor.
- **One session model.** Browsers keep an httpOnly cookie; the apps exchange
  credentials for a bearer token stored in the OS keystore (Android app-private
  storage excluded from backup, Windows DPAPI for the current user).
- **Paper & Ink.** One palette, one mark, one icon set across all four targets,
  with a letterpress feel and no decorative gradients.
- **Accounts that survive.** Recovery codes (`BLIT-…`) reset a password without
  email or Google, are shown once, and rotate on use.

## Signing in

Pick your server on the sign-in screen; the default is the hosted Booklit. If you
run your own, paste its address there — the apps remember it.

- New here? **Create account**. You get a recovery code: write it down, it is the
  only way back in without email.
- Forgot your password? Use the code. Without one, an admin reset is required.

## Known limits

- Duels and live camera page verification are web-only for now. Sessions logged in
  the apps are honest but unverified, and are labelled that way.
- Google sign-in and emailed reset links need server-side credentials
  (`GOOGLE_CLIENT_ID`/`SECRET`, `RESEND_API_KEY`). Recovery codes work out of the box.
- iOS is delivered as an installed web app by design — there is no App Store build.
