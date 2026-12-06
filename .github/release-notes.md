# Booklit v1.2.0 — read before you sign up, and a pile that asks to be picked up

## What changed

**You can read without an account.**

Opening Booklit no longer stops at a sign-in wall. *Read without an account* gives
you a real shelf on the device: log sessions, add books, keep a TBR, watch your
own progress. The account-only parts are stated plainly instead of hidden — the
feed, challenges, streaks and online book search show a short card explaining
what an account adds, and the button to make one is right there.

When you do create an account, the local shelf moves onto it: every book, session,
TBR item and daily total is re-keyed to the account and pushed to the server, and
the app tells you how many items came along. Nothing is stranded in a browser.

**The paper is paper now.**

The old texture was per-pixel fractal noise, which is why it read as static and
never blended. It is rebuilt as material: fibres are walked with a soft brush so
each strand has a spine and a feathered edge, the fine tooth is smoothly
interpolated value noise, and the whole sheet is blurred once before its alpha is
baked down to a warm 7%. It multiplies into the paper colour instead of sitting on
top of it, on the website and in both native apps. The texture generator also went
from five minutes to under three seconds.

**A pile, not a to-do list.**

The TBR screen is now a physical stack: one card in front, two shoulders behind
it, the rest of the list as spines underneath. The front card is draggable —
right to open the book, left to bury it — with the gesture explained on the card
itself. Books carry their measured finish time, not just a title.

**Matching that explains itself.**

- `GET /api/discover` ranks readers and books from a taste vector built from what
  you actually finish: genre mass weighted by status and rating, difficulty band,
  measured pace, and whether you finish short books.
- Readers are matched by cosine similarity of those vectors, lifted by an existing
  tether and a shared current read, with the reason attached ("Both read history
  and poetry · Reads at your pace").
- Books are matched across the shared catalogue — genre affinity, difficulty
  proximity, length against your pace, one book per author — and the Discover
  screen shows why each one is there.
- The feed is ordered by affinity-weighted recency instead of insertion order, and
  each event says why it is in your feed.

**Everything moves.**

Views settle in from a hair below with a short blur, keeping their scroll and
state; cards lift on hover and compress on press; the pile's cards spring, rotate
under the hand and fade out in the direction you threw them.

**Running it free for ~200 readers** is written down in `docs/DEPLOYMENT.md`:
Render's free web service for the server, Supabase's free Postgres for the
document, GitHub Actions and Releases for the builds, Safari *Add to Home Screen*
for iOS. It includes the SQL, the environment variables, the sizing evidence
(`npm run db:report`), the boot-time compaction that keeps the document from
bloating, and the limits worth knowing.

## Install

| Platform | File | Notes |
| --- | --- | --- |
| Android | `Booklit-Android.apk` | Sideload; Android warns because it is debug-signed |
| Windows | `Booklit-Windows-Setup.exe` | Per-user install, `{localappdata}\Programs\Booklit` |
| Windows portable | `Booklit-Windows-Portable.zip` | Unzip and run, no install |
| iPhone / iPad | the website | Safari → Share → Add to Home Screen |
| Web | your deployed URL | Full experience |

Both native apps need a server address. On first launch they probe it; if there is
no answer, a banner opens the address field. Set it in **Profile → Server**, press
**Test**, then **Use this server**. Without one, accounts and the feed cannot work —
local reading still can.

## Still true, still stated

- APK is debug-signed and Windows builds are unsigned; both show platform warnings.
- Google sign-in needs `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`; password-reset
  email needs `RESEND_API_KEY` and `BOOKLIT_MAIL_FROM`. Recovery codes are the
  out-of-the-box reset.
- Duels and live camera verification are web-only; native apps record the session
  and mark camera checks `verified: false` rather than pretending.
