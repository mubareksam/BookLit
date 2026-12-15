# Booklit — Verified Cross-Platform Reading Habit System

**Booklit** is an offline-first Next.js App Router PWA reading habit platform designed around a reader-first trust contract: *feel like a coach that occasionally asks “show me you’re still here,” never a proctor waiting to catch you.*

## Start without a name

Booklit is a habit app, so the habit tools do not ask for an email. **Read without
an account** opens a real shelf on the device: add books, log sessions, keep the
pile, watch your own numbers. The feed, challenges, streaks and online search need
an account — they compare you to other people — and each says so in one short card
rather than failing. When you do make an account, that whole local shelf moves
onto it and syncs.

## Before you sign in

Both native apps need to know **your** Booklit server — there is no default
deployment. On first run they probe the stored address and say *no answer* if
nothing replies; open **Profile → Server → Change address**, paste your URL, press
**Test**, then **Use this server**. The same URL in a browser is the same account.

## Download

Every release is a set of ready-to-run downloads — no toolchain, no store account:

| Device | Get |
| --- | --- |
| Windows 10/11 (x64) | [`Booklit-Windows-Setup.exe`](https://github.com/mubareksam/BookLit/releases/latest/download/Booklit-Windows-Setup.exe) — per-user installer, no admin prompt |
| Windows, portable | [`Booklit-Windows-Portable.zip`](https://github.com/mubareksam/BookLit/releases/latest/download/Booklit-Windows-Portable.zip) — unzip and run |
| Android 8.0+ | [`Booklit-Android.apk`](https://github.com/mubareksam/BookLit/releases/latest/download/Booklit-Android.apk) — sideload it |
| iPhone / iPad | open the site in Safari → Share → **Add to Home Screen** |
| Any browser | open the site |

See [Releases](https://github.com/mubareksam/BookLit/releases) for the notes and
older builds. The apps open without an account: look around, then sign in from
inside the app when you want to save something.

## Key Capabilities

- **Two Purpose-Built Interaction Profiles on Shared Domain Logic**:
  - **Desktop Web (`(pointer: fine)` / desktop browsers)**: Persistent left sidebar, dense KPI coach dashboard, multi-column filterable library, expandable session verification timelines, hover WPM/trust tooltips, and keyboard-first navigation (`/` search, `S` start session, `E` end session, `G` then `D` dashboard).
  - **Installed Touch PWA (`(pointer: coarse)` / standalone display mode)**: Safe-area thumb-zone bottom navigation (`Home · TBR · [Center Scan] · Stats · Profile`), horizontal swipeable current-read deck, long-press quick-action bottom sheet, one-screen calm OLED timer flow, native Chromium `beforeinstallprompt` + iOS Safari manual “Share → Add to Home Screen” banner.
- **Offline-First Persistence (`Dexie` IndexedDB + Sync Queue + Supabase RLS)**:
  - All reading drafts, books, sessions, verification events, TBR items, and daily aggregates persist locally in IndexedDB first and sync automatically via `/api/sync` (and optional Supabase backend with strict `user_id = auth.uid()` Row Level Security in `supabase/migrations/0001_booklit_schema_and_rls.sql`).
- **Tiered Probabilistic Verification & 7-Day Strike Cure Engine**:
  - **Tier 0 (Passive)**: Genre-calibrated speed plausibility, monotonic vs. wall-clock drift check, and screen-off-tolerant focus tracking.
  - **Tier 1 (Low-Friction Scan / Progress)**: Start & end page scan via in-browser `Tesseract.js` + optical line-density estimation + server fallback (`/api/ocr`), or Kindle/Kobo/Apple Books share-sheet progress delta (±35% generous tolerance).
  - **Tier 2 (Random 5–10s Passage Check)**: Rate-limited `/api/verify-speech` endpoint with normalized token matching (≥60% standard, ≥46% quiet Whisper Mode + pause fluency) and immediate raw-audio discard unless debug retention is explicitly enabled. Includes optional passage-grounded Comprehension Micro-Checks.
  - **Tier 3 (Escalation & Cure)**: Strikes require ≥2 independent adverse signals (never a single Tier 2 mismatch), preserve historical verified minutes, and can be cured within 7 days by completing a ≥10-minute verified session.
- **The E-Reader Seal (`src/lib/domain/ereaderSeal.ts`)**: an e-book session is credited by what the reader did, not by the clock — a stopwatch with a "still reading?" button proves nothing, so it was replaced:
  - **Foreground only.** Time with the app behind another window is not reading, and coverage is measured, not assumed.
  - **Time lives between page turns**, each stretch capped, the stretch after the last turn tighter still, and never more than the wall span.
  - **A page has a floor.** Turns faster than a page can be read mean the pages were not read.
  - **The words have to change.** Recall anchors must be prose and must differ page to page; the same few words on two pages is a pasted answer.
  - **A person does not keep a beat.** With a dozen turns and a coefficient of variation under 0.15 the cadence was manufactured, and the session is refused a seal. Both native clients run the same two constants while the reader is still reading, so the warning arrives before the verdict does.
  - **One session at a time.** Two verified sessions that overlap by more than five minutes cannot both be a person reading; the second does not verify.
  - **A book has a last page.** A session that ends past the book's own page count is refused (`past_the_last_page`), in every medium — the pages it claims were not read, so they are not credited.
  - **Long reading leaves a memory.** Past forty-five credited minutes, two recalled lines are required: page turns prove the screen moved, and nothing else about a three-quarter-hour scroll looks different from reading.
  - **The voice check is signed, not reported.** A phone or the desktop listens with its own speech recogniser, posts the transcript (never the audio), and gets back a signed receipt naming the reader and the verdict. Session scoring reads the receipt and never a client's summary, so "I passed the voice check" is not something a client can type — and a device that cannot listen takes no check rather than a failed one.
  - **The passage check is set and marked by the server.** One sentence is cut from a page the reader actually scanned; the answer rides inside a signed token, never in the response, so a client cannot read the key or mark its own paper.
  - **Recall is not a canned line.** Anchors are stored as short FNV-1a fingerprints, never as the sentence; a line that has already answered two earlier sessions is flagged as recycled and does not verify.
- **Bayesian Genre Reading-Speed Model & Finish Forecasts**:
  - Supports Academic, Technical, Religious, Poetry, Philosophy, History, Reference, Children’s, General Nonfiction, and Fiction—blending population priors with personal verified WPM history.
- **Local-First Guest Shelves**: a reserved local identity (`src/lib/guest.ts`) means every Dexie query, view and session flow works unchanged before signup; a guest's writes never enter the sync queue, and `claimLocalShelf` re-keys the whole shelf onto the account on first sign-in.
- **Matching That Explains Itself (`/api/discover`)**: a taste vector built from what you finish (status × rating weighted genres, difficulty band, measured pace, short-book preference) drives cosine reader matching — lifted by existing tethers and shared current reads — and catalogue-wide book matching with difficulty, length-against-pace and one-book-per-author diversity. Every result carries its reason.
- **An Affinity-Ordered Feed**: `feedWeight` mixes a 36-hour recency half-life with the actor's taste affinity, so a reader you match with can outrank a stranger's fresher event; each item states why it is there.
- **The Pile (TBR)**: not a checklist — a physical stack with one card in front and shoulders behind it. Drag right to open the book, left to bury it, with the gesture labelled on the card and measured finish times on every book.
- **Paper That Blends**: `scripts/build-textures.py` brushes fibres along their length, builds tooth from smooth value noise, blurs once, and bakes a low warm alpha, so the texture multiplies into the paper instead of sitting on it as static (and builds in seconds, not minutes).
- **Privacy-Preserving Live Watch, TBR Drag-Reorder, Separate App Foreground Telemetry, Year-in-Books Recap, and Full CSV/JSON Data Export + Account Deletion**.

## Running it for free

**First time deploying?** [`docs/SETUP.md`](docs/SETUP.md) is the ten-minute,
click-by-click database setup — do that one first, or accounts will vanish when the
free host sleeps.

[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) is the whole recipe for ~200 readers at
zero cost: Render's free web service, Supabase's free Postgres for the shared
document, GitHub Actions and Releases for the builds, and Safari *Add to Home
Screen* for iOS. It carries the SQL, the environment variables, the sizing
evidence and the honest limits.

```bash
npm run db:report        # bytes per section, per reader, and a 200-reader projection
```

## Running Locally

```bash
npm install
npm test        # Runs domain invariant verification suite
npm run dev     # Starts Next.js server on 0.0.0.0:3000
```

## Durable accounts & data (survive app updates)

Every account, shelf, note, tether, spark, duel and challenge lives in the
server's database as **rows, not one document**:

| Table | Holds | Written when |
| --- | --- | --- |
| `booklit_accounts` | one row per account: profile + credentials | that account changes |
| `booklit_user_data` | one row per reader: books, sessions, notes, TBR, totals | that reader syncs |
| `booklit_shared` | the social graph: feed, tethers, sparks, duels, challenges | someone is social |

Each write is a transaction that touches only the rows that changed, and the
lookup indexes (email → id, username → id, Google subject → id) are rebuilt from
the account rows themselves, so signing in never depends on a side file that can
drift or be wiped.

Three rules protect the data, and each one answers a failure that happened:

1. **Read before write.** If the database cannot be read, the process keeps
   serving what it has and refuses to write to it. A host that wakes up blind can
   no longer overwrite the database with an empty document.
2. **The guard.** Accounts are never deleted unless the caller says so (account
   deletion, or a signup rollback), and a shelf that suddenly has fewer records
   than the stored one is rejected and replaced by the fuller revision.
3. **Only what changed.** A reader syncing a book writes one row. Two readers
   syncing at once cannot erase each other, and the row timestamp makes a stale
   copy lose to a newer one.

| Order | Backend | Survives restarts | How to enable |
| --- | --- | --- | --- |
| 1 | **Postgres** (Supabase, Neon, Render PG) | ✅ | `BOOKLIT_DATABASE_URL=postgres://…` — tables create themselves |
| 2 | **Supabase REST** | ✅ | `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (run the SQL once) |
| 3 | **Persistent disk** | ✅ (paid) | `BOOKLIT_DATA_DIR=/var/data/booklit` + a mounted disk |
| 4 | **Local `.data/`** | ❌ | the default, for development |

On a free host, anything below option 1 is a promise the platform will break: the
container is recycled when it sleeps, and the folder goes with it. `GET
/api/health` says so out loud — `storage.dataLossRisk`, `storage.layout`,
`storage.writesBlocked` and `storage.restoredAccounts` (how many deletions the
guard refused).

### Option A — Postgres (recommended)

Copy the connection string from Supabase → **Project settings → Database →
Connection string (URI)**, then set:

```
# direct (5432) or pooled (6543) both work; extra driver params are ignored
BOOKLIT_DATABASE_URL=postgresql://postgres:PASSWORD@db.PROJECT.supabase.co:5432/postgres
BOOKLIT_AUTH_SECRET=<long random string, keep it stable>
```

Nothing else: the server creates `booklit_accounts`, `booklit_user_data`,
`booklit_shared` and `booklit_store_archive` on first boot, and imports (then
archives) any legacy `booklit_store` document it finds. `BOOKLIT_DB_SSL=0` only
for a local Postgres without TLS.

### Option B — Supabase REST

Run this once in the SQL editor, then set `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY`:

```sql
create table if not exists public.booklit_accounts (
  id text primary key, username text not null default '', email text, google_sub text,
  created_at text not null, profile jsonb not null,
  password_salt text not null default '', password_hash text not null default '',
  recovery_salt text, recovery_hash text, recovery_issued_at text, email_verified_at text,
  updated_at text not null
);
create unique index if not exists booklit_accounts_username_idx on public.booklit_accounts (lower(username)) where username <> '';
create unique index if not exists booklit_accounts_email_idx on public.booklit_accounts (lower(email)) where email is not null and email <> '';
create table if not exists public.booklit_user_data (
  user_id text primary key, payload jsonb not null, records integer not null default 0, updated_at text not null
);
create table if not exists public.booklit_shared (
  id text primary key, payload jsonb not null, updated_at text not null
);
alter table public.booklit_accounts enable row level security;
alter table public.booklit_user_data enable row level security;
alter table public.booklit_shared enable row level security;
```

RLS with no policies means only the service-role key (server side) can read them.

### Option C — Persistent disk

Mount a disk (Render: *Disk → mount path `/var/data`*, paid instances) and set
`BOOKLIT_DATA_DIR=/var/data/booklit`. The working copy is written atomically with
a `.backup` revision, so a crashed write cannot lose history.

### Notes

- Sign-in restores the reader's cloud snapshot into IndexedDB; local data is
  merge-only (never dropped) and IndexedDB is namespaced per account.
- "Delete Account" permanently removes the account row and its shelf, plus
  tethers, sparks, duel and challenge entries — the one path allowed to delete.
- Older `.data/booklit-prod-v2.json` files and legacy `booklit_store` documents
  keep working; both are lifted into rows on first boot.
- Never point two instances at the store without the row-level writes above: with
  them, the free tier's single instance is plenty for 200 readers.

## Sign-in methods

Booklit supports three ways into the same account — all of them land on the same
user id, so books, sessions, tethers and sparks stay intact whichever you use.

| Method | Where it is configured |
| --- | --- |
| Email + password | always on |
| Google (sign in **and** create account) | `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` |
| Forgot password (one-time email link) | `RESEND_API_KEY` (+ `BOOKLIT_MAIL_FROM`) |

### Google Sign-In

1. Google Cloud Console → **APIs & Services → OAuth consent screen** → publish (External, Testing is fine for your own account).
2. **Credentials → Create credentials → OAuth client ID → Web application**.
3. Add the authorized redirect URI exactly as the server will send it:
   `https://<your-domain>/api/auth/google/callback`
   (local: `http://localhost:3000/api/auth/google/callback`).
4. Set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in the environment and redeploy.

Behaviour:

- New Google account → an account is created with a handle derived from the email
  (`leul.tesfaye@gmail.com` → `leul_tesfaye`, auto-suffixed if taken). The handle can
  be changed later in Profile.
- Google email already registered with a password → the two are **linked**: same
  user id, same history, password sign-in keeps working.
- Tokens are verified server-side against Google's JWKS (signature, issuer,
  audience, expiry) and the email must be verified by Google. A failed or forged
  callback never creates a session.
- If `GOOGLE_*` is not set, the button still explains that the deployment has not
  enabled it yet — it never half-signs anyone in.

### Forgot password

`POST /api/auth/password/request` issues a **single-use, 60-minute** token for the
email on file and emails `<your-site>/?reset=<token>`. Tokens are stored only as
SHA-256 hashes, are invalidated after use, and a newer request kills older links.
The response is identical for unknown addresses (no account enumeration).

Email delivery uses [Resend](https://resend.com) (`RESEND_API_KEY`). Without it the
link is still generated — in development the API returns it so you can test the
flow, and the server log prints it; in production the reader is told plainly that
email delivery is not configured. Signed-in readers can trigger the same link from
**Profile → Sign-in & Password**.

## Verifying a change

```bash
npx tsc --noEmit          # types
npm test                  # domain, storage, sign-in and native-client invariants
npm run build             # production build
npm run dev               # in one terminal…
npm run smoke             # …then in another: every API route, end to end
npm run test:ui           # …and the React screens in jsdom (needs Node 22+)
```

`npm run smoke` registers a throwaway reader, drives every route the clients use
and checks the answers they depend on: a challenge join that says `joined`, a
turn-less e-reader session that comes back graded rather than refused, an export
that carries the evidence, an archive loaded back into a second account (rows
restored, account untouched), and a delete that really deletes. It prints only the
failures unless you set `SMOKE_VERBOSE=1`, and it is what `.github/workflows/web.yml`
runs on every push, against a production build.

`npm run test:ui` mounts the real provider, auth screen and Add Book modal in
jsdom (with fake IndexedDB and a cookie jar) and asserts the flows readers touch:
sign-in screen renders, Google/setup hints appear, "Forgot password?" opens the
reset form, account creation signs in, Add Book opens and its fuzzy search saves a
book to both IndexedDB *and* the server store. It fails loudly on React errors
such as a changed hook order.

## Four targets, one server

Booklit ships the same product four ways. Every one signs in through the same HTTP
API and reads the same accounts, so a shelf added on the phone shows up on the
laptop with unchanged trust scores, streaks and verification tiers.

| Target | Built with | Artifact |
| --- | --- | --- |
| Android | Kotlin + Jetpack Compose (`native/android`) | `app-debug.apk` from Gradle |
| Windows | C# + WinUI 3 / .NET 8 (`native/windows`) | self-contained `win-x64` folder + zip |
| Website | Next.js (`next start`) | the deployed app |
| iOS / iPadOS | the website, installed to the Home Screen | icon + splash, full-screen |

There are no wrappers and no embedded browser: the Android and Windows screens
are drawn with their own toolkits. `native/README.md` has the per-app detail.

### Authentication for the native apps

Browsers keep the httpOnly session cookie. Native clients call
`POST /api/auth/token` (and `/api/auth/token/recover` for a recovery code) and get
back an HMAC session token they send as `Authorization: Bearer …` on every
request — the same token the cookie carries, so one code path serves all four.
The token lives in the OS keystore, never in a web page:

- **Android** — app-private `SharedPreferences("booklit_session")`, excluded from
  cloud backup and device transfer by `data_extraction_rules.xml`.
- **Windows** — DPAPI (`ProtectedData`, current user) over
  `%LOCALAPPDATA%\Booklit\session.bin`.

Release builds refuse cleartext HTTP, and both apps let the reader point at a
different server from the sign-in screen.

### Before you sign in

Both native apps need to know **your** Booklit server — there is no default
deployment. On first run they probe the stored address and say *no answer* if
nothing replies; open **Profile → Server → Change address**, paste your URL, press
**Test**, then **Use this server**. The same URL in a browser is the same account.

## Downloading a build

Tag a release (`v1.0.0`) and the `Native apps` workflow publishes a GitHub release
with three assets, so nobody needs a toolchain to try Booklit:

| Asset | What it is |
| --- | --- |
| `Booklit-Windows-Setup.exe` | Inno Setup installer: Start-menu entry, optional desktop shortcut, uninstaller, per-user (no admin prompt) |
| `Booklit-Windows-Portable.zip` | the same self-contained folder, unzipped and run |
| `Booklit-Android.apk` | debug-signed APK for sideloading on Android 8.0+ |

The release body is `.github/release-notes.md`; the notes are plain install steps.

### Building the binaries

`.github/workflows/native-apps.yml` builds both native apps on every push to
`main`, every `v*` tag, and every pull request that touches `native/` or `src/`.
It uploads `booklit-android-apk` and `booklit-windows`, and keeps the compiler
logs as separate artifacts when a build fails. Set the repository variable
`BOOKLIT_APP_URL` to the server the apps should default to.

Local equivalents:

```bash
cd native/android && gradle assembleDebug -PbooklitBaseUrl=https://your-app.example
dotnet publish native/windows/Booklit.Windows/Booklit.Windows.csproj \
  -c Release -r win-x64 -p:Platform=x64 -o out/windows
```

Both need their platform toolchain (JDK 17 + Android SDK; .NET 8 SDK with the
Windows App SDK tooling that `EnableMsixTooling` turns on). Build the Windows app
with the .NET 8 SDK — `native/windows/global.json` pins it, because
WindowsAppSDK 1.6's PRI tasks cannot load from newer SDKs.

### The design system (both apps)

| Concern | Source of truth |
| --- | --- |
| Colour + space + type scale | `src/app/globals.css` (web), `ui/theme/Theme.kt` (Android), `Theme.xaml` + `ThemeSwitcher.cs` (Windows) — the same sixteen tokens in four stocks, compared by `scripts/verify-design.ts` on every build |
| Fonts | `scripts/build-fonts.py` cuts static TTFs from the site's variable fonts into `res/font` and `Assets/Fonts` |
| Paper texture | `scripts/build-textures.py` brushes the fibres, blurs the tooth and bakes one low warm alpha into the app assets (seconds, not minutes) |
| Icons | one engraved set on a 24-unit grid (`InkGlyph`), mirrored as Paths in the rail |
| Motion | 200–280ms easing, entrance stagger, sliding tab indicator, letterpress springs |

Both scripts are deterministic and checked in: rerun them only when the type or the
texture changes.

### Reading without an account

Neither app opens on a login wall. The window/screen lands on **Today** as a guest:
you can walk through Today, Library, Feed and Profile, and the sign-in sheet opens
from the rail (Windows), the Profile tab or the strip above the tab bar (Android)
whenever you want it. Anything that would write to the server — adding a book,
logging a session, minting a code — opens that sheet first instead of failing.
Sign out and you are back on the guest shelf, not on a wall.

### What the native apps cover

Sign in, create an account, reset with a recovery code, mint a fresh code; Today
(streak, session, Honest Rate), Library (search + add books), the pile, notes,
feed, reader profiles and the arena (Android), and Profile with dark stock.

Sessions are scored on the server. Both clients send evidence — start/end page, the
first and last line typed from those pages, and a monotonic stopwatch — to
`POST /api/sessions/score`, which runs the same verification engine the website
runs. A native client cannot award itself a trust score, and typed lines never make
a session `verified` or duel-eligible: only a live page scan does.

### iPhone and iPad

The web app is the iOS app. Safari → **Share → Add to Home Screen** installs it
with the Booklit icon; `layout.tsx` and `IosSplashLinks` supply the standalone meta
tags and ten launch images, and `globals.css` hardens the iOS details (`dvh`
sizing, 16px inputs so focusing a field never zooms, no long-press callout).
There is no App Store build, no native iOS binary and no signing to configure.

`npm test` runs `scripts/verify-native-apps.ts`, which fails the build if a wrapper
or embedded browser reappears, if the apps stop using bearer auth, if the palette
drifts off Paper & Ink, if a native screen calls an `/api/...` route the server
does not serve, if the iOS metadata or launch images go missing, or if the CI jobs
stop producing artifacts.

> Store publishing (Microsoft Store / Play Store) is intentionally left out of
> the repo: it needs your signing certificates and a Play Console listing. The APK
> and Windows zip produced above are ready to be signed with your keys.