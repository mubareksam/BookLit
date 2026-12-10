# Running Booklit for ~200 readers, for free

One server serves all three clients: the website, the Android app, and the
Windows app all talk to the same Next.js API, so there is exactly one place
where accounts, tethers and shelves live.

This is the configuration that costs nothing at 200 readers:

| Piece | Service | Free tier | Why this one |
| --- | --- | --- | --- |
| Website + API | Render, free web service | 512 MB RAM, cold start after idle | Zero config from this repo (`render.yaml`) |
| Durable data | Supabase Postgres, free | 500 MB database | Survives restarts; Render's free disk does not |
| Android build | GitHub Actions | 2,000 minutes/month | Already wired in `native-apps.yml` |
| Release hosting | GitHub Releases | — | APK, portable zip, installer |
| iOS | Safari → Add to Home Screen | — | No Apple account, no App Store review |

Nothing here needs a credit card. The honest trade-offs are listed at the end.

## 1. Create the database

> First time? [`SETUP.md`](SETUP.md) is the same thing as a numbered walk-through
> with the exact screens and the exact values to look for. This section is the
> reference version.

The free Render instance **recycles its container whenever it sleeps**, and any
file on that container goes with it. That is why accounts disappeared after a
session of inactivity: nothing was wrong with the accounts, the disk had been
erased. A database is not an optimisation here, it is the difference between a
product and a demo.

In Supabase: **New project → Project settings → Database → Connection string →
URI**. Copy it, and put it in Render as `BOOKLIT_DATABASE_URL`. Nothing else is
needed: on first boot Booklit creates its own tables.

```text
# preferred: Session pooler (IPv4, works from Render and other free hosts)
BOOKLIT_DATABASE_URL = postgresql://postgres.PROJECT:PASSWORD@aws-0-REGION.pooler.supabase.com:5432/postgres
# Supabase's direct host is IPv6-only and Render is an IPv4-only network, so the
# direct string fails with ENETUNREACH; the shared pooler is IPv4 on every plan.
# Also fine: transaction pooler (6543) — but *not* the direct
# db.PROJECT.supabase.co string from a host without IPv6 (error: ENETUNREACH)
```

What the server creates, and why:

| Table | Row | Effect |
| --- | --- | --- |
| `booklit_accounts` | one per account | a reader's profile and credentials |
| `booklit_user_data` | one per reader | their books, sessions, notes, TBR, totals |
| `booklit_shared` | one | the feed, tethers, sparks, duels, challenges |
| `booklit_store_archive` | a snapshot | the old single document, kept after migration |

Lookup indexes are rebuilt from the account rows, so sign-in works even if a
secondary index is empty. Writes are transactional and diffed: only the rows that
changed are sent, and a shelf write only lands if its timestamp is not older than
what the database already holds.

**If you would rather stay on Supabase's REST API** (no connection string), run
the SQL in `README.md → Option B` once and set `SUPABASE_URL` +
`SUPABASE_SERVICE_ROLE_KEY`. The app detects which layout exists at runtime, so
an existing `booklit_store` document keeps working until the tables are in place —
and is then imported into rows and archived, never deleted.

## 2. Put the server on Render

1. **New → Blueprint**, point it at this repository. `render.yaml` creates the
   service with `BOOKLIT_AUTH_SECRET` generated once and kept stable.
2. In the service's **Environment**, paste `BOOKLIT_DATABASE_URL`.
3. Deploy. The boot log says what it found:
   `[booklit] database ready (accounts, shelves)` or, if the environment is
   missing, a warning that accounts will not survive a restart.
4. Check `https://<service>.onrender.com/api/health`:

```json
{
  "status": "ok",
  "storage": {
    "layout": "postgres",
    "database": "postgres:aws-0-….pooler.supabase.com",
    "durable": true,
    "dataLossRisk": false,
    "writesBlocked": false,
    "restoredAccounts": 0
  },
  "accounts": 200
}
```

`dataLossRisk: true` means no database is configured. `writesBlocked: true` means
the database exists but this process could not read it — it is serving the last
known copy and refusing to overwrite anything, which is the safe failure.
`restoredAccounts` counts deletions the guard refused; a number above zero means
it saved a reader from a bad write.

Two more worth setting, because they gate features rather than polish:

- `BOOKLIT_CHALLENGE_SECRET` — at least 16 characters. Signs the possession
  challenges and their receipts. Without it the server generates a key at boot,
  which works, but every challenge issued before a deploy stops verifying:
  readers mid-session are simply asked again.
- `BOOKLIT_REVIEW_KEY` — at least 12 characters. The key a moderator sends as
  `x-booklit-review-key` to `/api/verify/review` to see and clear the queue of
  scans that needed a human. Without it that endpoint answers 503 on purpose:
  no key, no entry to readers' evidence.

Optional, only if you want them:

- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — Google sign-in. Whitelist
  `https://<service>.onrender.com/api/auth/google/callback`.
- `RESEND_API_KEY` / `BOOKLIT_MAIL_FROM` — password-reset email. Without it,
  recovery codes remain the working reset path (they are generated at signup
  and on recovery, with no email configured).

## 3. Point the apps at it

- **Website / iOS**: open the deployed URL once; the PWA installs from there.
- **Android**: `gradle assembleDebug -PbooklitBaseUrl=https://<service>.onrender.com`,
  or install the released APK and set the address in **Profile → Server**.
- **Windows**: same, through **Profile → Server → Change address**.

The address is editable inside every client because a hard-coded host is how
the first release broke sign-in. Each client probes `/api/health` and says
plainly when it cannot reach the server.

## 4. How the data is shaped, and what it costs

Rows, one per reader — not a single document. That matters for more than tidiness:

- **Writes are small.** Adding a session rewrites one reader's row (tens of KB),
  not the whole database, so cost does not grow with the number of readers.
- **Writes cannot cross readers.** Two people syncing at the same time touch two
  rows. Under the old document, the second write silently erased the first.
- **A cold process cannot empty it.** The guard refuses a write that would delete
  an account or shrink a shelf, so the free tier's sleep/wake cycle can no longer
  take data with it.

Measure it rather than guess:

```bash
npm run db:report                 # local working copy
npx tsx scripts/db-report.ts dump.json
```

An active reader with a full shelf and a year of sessions is a few hundred
kilobytes; 200 of them land in the low tens of megabytes, well inside the free
500 MB. `verify-db.ts` proves the round trip: it writes 200 accounts and shelves,
deletes the working directory to simulate a recycled container, and asserts that
all 200 accounts and shelves come back, with sign-in working for the last one.

### Keep the desk warm (free tier only)

A free instance sleeps after ~15 quiet minutes, and the next reader waits 20–40
seconds for it. Point a free uptime monitor at the ping route every 5–10 minutes:

```
https://<your-service>.onrender.com/api/ping
```

`/api/ping` answers in a millisecond and touches nothing — no store hydration, no
database write. `/api/health` is for humans (it reads the database and reports
layout, risk and pending rows); do not monitor that one.

Clients already behave well when the instance is cold: after three seconds the
page says "waking up your desk…", after twenty-five it offers a retry, and the
landing copy is in the server-rendered HTML, so the first byte is never a blank
screen.

Keeping it lean is deliberate:

- the activity feed is capped at 120 events;
- a boot-time hygiene pass drops sparks whose events have rotated out of the
  feed, caps spark lists, and removes tethers to deleted accounts — and it is
  **skipped entirely when the view of the database is empty or blind**, because
  that is exactly when it used to do damage;
- sessions store their verification trail but not audio — recordings are only
  kept locally, and only when `retainAudioForDebug` is on.

## 5. Operating it

- **Backups**: Supabase's free tier keeps daily backups for 7 days; the tables are
  ordinary Postgres, so `pg_dump` works. The pre-migration document is kept in
  `booklit_store_archive`.
- **Cold starts**: Render's free service sleeps after idle. The first request
  after a sleep takes 10–30 s; the clients show a connection state rather than a
  blank screen. Nothing is lost, because nothing lived in that container.
- **Two instances**: row-level writes make it safe to run more than one, and the
  row timestamp means a stale copy loses to a newer one. A single instance is
  still what 200 readers need.
- **A database you cannot reach** does not break browsing: the process serves its
  last known copy and marks writes blocked. Sign-ups and deletions answer 503 with
  the reason instead of pretending to have saved.

## 6. Limits worth stating plainly

- The release APK is debug-signed; Android will warn on install. A Play upload
  needs a release keystore, which is a separate decision.
- The Windows builds are unsigned, so SmartScreen shows a first-run warning.
- Duels and live camera verification are web-only (browser camera APIs). The
  native apps submit evidence — pages, typed page lines, a monotonic stopwatch —
  to `POST /api/sessions/score` and show the tier the server returns. A typed line
  is creditable but never `verified`, so no native session can claim a camera scan
  or settle a duel.
- The Windows client does not yet have the arena or the analytics screen; its
  notes, the pile, timed sessions and dark stock are in place.
- Google sign-in and email delivery are optional and off unless you add the
  keys above. Recovery codes work with no third-party service.
- Free hosting is free because it sleeps and shares CPU. It is the right answer
  for 200 readers and the wrong answer for 20,000.
- A free Render service **must** have a database behind it. If
  `storage.dataLossRisk` is true, accounts will be lost on the next restart — the
  free tier is honest about this, and `/api/health` says it in one field.
