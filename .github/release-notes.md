# Booklit v1.3.0 — the same honest number on every screen

## What changed

**A session is now verified the same way everywhere.**

The phone and the desktop used to mark a session read the moment you tapped a
button. That is the one thing Booklit exists to prevent, so it is gone.

Every client now submits *evidence* to one endpoint, `POST /api/sessions/score`:

- the page you opened on and the page you stopped on,
- the first line and the last line you typed from those pages,
- a monotonic stopwatch — the phone counts seconds while you read, the desktop
  keeps a `Stopwatch`, and neither can be edited afterwards.

The server runs the same verification engine the website has always used, and
returns the tier, the flags, the strike (if any) and the Honest Rate *before and
after*. A typed line is recorded as evidence, never as a scan: the session can be
clean, credited and still unverified, and it can never settle a duel. The app says
that plainly on the receipt instead of implying otherwise.

**One Honest Rate, computed one way.**

`computeReaderHonesty` is now the only honesty formula in the product: the newest
40 sessions, weighted with a 30-day half-life, minus 90 points per active strike
(capped at 360). The website, the reader profile and both native clients read that
single number, so nobody can see 780 on the phone and 940 on the web for the same
account. Strike deductions are shown as a line, not hidden inside a percentage.

**Android catches up, in its own hand.**

- **Notes**: two kinds, as on the web — a sticky you keep in sight and a page note
  anchored to a book and page, tinted and tilted like paper. Device-first, merged
  on refresh, synced as `entity: 'note'`.
- **Reader Profile**: rank, Honest Rate with its strike penalty spelled out,
  streaks, duels, tethers, sparks, what they are reading now and the badges —
  opened by tapping a name in the feed, with a tether button at the bottom.
- **A feed you can act on**: spark a session (an endorsement that lands on the
  author's profile), open a reader, refresh by hand. The row prints why it is
  there and how closely their taste matches yours.
- **The pile**, **analytics** and **the arena** as native screens behind the
  overflow card, so the tab bar stays five wide.
- **Dark stock**, stored as a preference (`system` / `paper` / `dark`), applied
  before the first frame, with the status bar flipping with it.

**Windows gets the same session flow, notes and dark stock.**

The desktop now opens a session with a start page and its first line, keeps a
stopwatch in the title bar while you read, and asks the server to score the
session when you close the book. The receipt shows the tier, the Honest Rate
before and after, the observed pace against the expected one, and every flag in
the server's words. Notes, the pile and a three-way appearance switch were added
alongside it.

**The greeting is finally the same everywhere.** Android derived the hour from
*midnight*, so every reader was told "Morning" whatever the clock said. It now
reads `LocalTime.now().hour`, the same rule the website and Windows already used:
before 12 morning, before 18 afternoon, otherwise evening — in the device's own
timezone.

**Website fixes from the same round of testing.**

- Desktop widths: the shell no longer turns the viewport into a scroll container
  (`overflow-x: clip`, `max-width: 100%`), so sticky headers stick and nothing
  spills past the page at PC sizes.
- Scrolling: the sign-in page and every long view scroll to the end at any height,
  including short laptop windows (`100dvh`).
- The "More" sheet: fixed header, scrollable body, background scroll locked — no
  broken component floating over the page.
- Spark now means something: it endorses a *session*, counts on the author's
  profile, and the button reads "Sparked" once you have done it.

**One default server, no typing.** Every build ships pointed at
`https://booklit-ozp0.onrender.com`. The address is still editable in Profile →
Server for anyone running their own, but first launch no longer asks.

## Install

| Platform | File | Notes |
| --- | --- | --- |
| Android | `Booklit-Android.apk` | Sideload; Android warns because it is debug-signed |
| Windows | `Booklit-Windows-Setup.exe` | Per-user install, `{localappdata}\Programs\Booklit` |
| Windows portable | `Booklit-Windows-Portable.zip` | Unzip and run, no install |
| iPhone / iPad | the website | Safari → Share → Add to Home Screen |
| Web | your deployed URL | Full experience |

## Still true, still stated

- APK is debug-signed and Windows builds are unsigned; both show platform warnings.
- Only a live page scan makes a session *verified*. Phones and desktops collect
  typed page evidence, which is creditable but never claimed as a scan.
- Google sign-in needs `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`; password-reset
  email needs `RESEND_API_KEY` and `BOOKLIT_MAIL_FROM`. Recovery codes are the
  out-of-the-box reset.
- Windows does not yet have the arena or the analytics screen the phone and the
  website have; duels and live camera checks remain web-only.
