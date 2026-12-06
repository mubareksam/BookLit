# Booklit v1.1.0 — a real paper desk, and sign-in that tells you why it failed

## What changed

**The apps were pointing at a server that does not exist.** Every build shipped
with `https://booklit.app` as its default address, so signing in and creating an
account looked broken — the button did nothing because there was nothing to talk
to. Now:

- the apps ask the configured address whether it is awake when they start;
- if it is not, a banner says *"No answer from <host>"* and opens the address field;
- the address lives in **Profile → Server** and in the sign-in sheet, with a
  **Test** button and a visible status (*server answered / no answer*);
- connection failures say *"Can't reach <host>. Check the server address, or your
  connection."* instead of a blank screen or a raw exception.

**Set your server before signing in:** open Profile → Server → *Change address*,
paste your Booklit URL (for example `https://booklit.onrender.com`), press **Test**,
then **Use this server**. The web app on that same URL is the account you will share.

**Craft pass on both apps**

- Real Fraunces (display + text), Instrument Sans and Caveat — the same three
  faces as the website, shipped as bundled TTFs. No system-serif fallback.
- Papers with tooth: tiled grain and fibre under every sheet, a lit top edge and a
  soft cast shadow, so a card reads as stock on a desk.
- One engraved icon set (24-unit grid, one stroke weight, round caps), with
  icon-only buttons where the meaning is obvious.
- Motion that follows the hand: sheets settle on entry, tabs slide, pages cross-fade,
  letterpress buttons compress and spring back.
- A 4dp space scale, 20dp gutters and 48dp touch targets. Button text can no longer
  touch an edge, and long titles ellipsise instead of clipping.

## Download

| Your device | Download this | Then |
| --- | --- | --- |
| **Windows 10/11 (64-bit)** | `Booklit-Windows-Setup.exe` | Double-click. Per-user install, no admin prompt. |
| **Windows, portable** | `Booklit-Windows-Portable.zip` | Unzip and run `Booklit.Windows.exe`. |
| **Android 8.0+** | `Booklit-Android.apk` | Open the file, allow install from this source. |
| **iPhone / iPad** | nothing | Safari → Share → **Add to Home Screen**. |
| **Any browser** | nothing | Just open the site. |

## Still true

- The apps open without an account. Look around, then sign in from inside the app;
  saving a book or logging a session is what asks for one.
- Recovery codes (`BLIT-…`) reset a password with no email and no Google.
- Duels and live camera verification stay on the web; app sessions are labelled
  *self-logged* and never claim a verified tier.
