# Running Booklit for ~200 readers, for free

One server serves all three clients: the website, the Android app, and the
Windows app all talk to the same Next.js API, so there is exactly one place
where accounts, tethers and shelves live.

This is the configuration that costs nothing at 200 readers:

| Piece | Service | Free tier | Why this one |
| --- | --- | --- | --- |
| Website + API | Render, free web service | 512 MB RAM, cold start after idle | Zero config from this repo (`render.yaml`) |
| Durable data | Supabase Postgres, free | 500 MB database | Survives redeploys; Render's free disk does not |
| Android build | GitHub Actions | 2,000 minutes/month | Already wired in `native-apps.yml` |
| Release hosting | GitHub Releases | — | APK, portable zip, installer |
| iOS | Safari → Add to Home Screen | — | No Apple account, no App Store review |

Nothing here needs a credit card. The honest trade-offs are listed at the end.

## 1. Create the database

In Supabase: **New project → SQL editor → run this once.**

```sql
create table if not exists booklit_store (
  id text primary key,
  document jsonb not null,
  updated_at timestamptz not null default now()
);

-- Only the service role touches this table; RLS stays on and no policies are
-- added, so an anonymous key can never read a reader's shelf.
alter table booklit_store enable row level security;
```

Then copy two values from **Project settings → API**:

- `SUPABASE_URL` — the project URL
- `SUPABASE_SERVICE_ROLE_KEY` — the **service role** key, not the anon key

## 2. Put the server on Render

1. **New → Blueprint**, point it at this repository. `render.yaml` creates the
   service with `BOOKLIT_AUTH_SECRET` generated once and kept stable.
2. In the service's **Environment**, paste `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY`, and leave `BOOKLIT_SUPABASE_TABLE=booklit_store`.
3. Deploy. The first boot finds an empty document and writes the first account.
4. Check `https://<service>.onrender.com/api/health` — it reports storage mode,
   account count, and the last durable write.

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

The server keeps one JSON document holding accounts, tethers, sparks, duels,
challenges, and a per-user bucket (books, sessions, verification events, TBR,
daily aggregates). Supabase stores it as a single `jsonb` row.

What that buys: one row to back up, no migrations for the first 200 readers,
and reads that never need a join.

What it costs: **every mutation rewrites the document.** Remote writes are
already coalesced, and the document is small — measure it rather than guess:

```bash
npm run db:report                 # local working copy
npx tsx scripts/db-report.ts dump.json
```

At the time of writing, an active reader with a full shelf and a year of
sessions is a few hundred kilobytes; 200 such readers land in the low tens of
megabytes, well inside the free 500 MB. The report prints the projection and
flags the moment it stops being comfortable.

Keeping it lean is deliberate:

- the activity feed is capped at 120 events;
- a boot-time hygiene pass drops sparks whose events have rotated out of the
  feed, caps spark lists, and removes tethers to deleted accounts
  (`compactServerStore` in `src/lib/server/store.ts`);
- sessions store their verification trail but not audio — recordings are only
  kept locally, and only when `retainAudioForDebug` is on.

When the document stops being cheap (roughly: >100 MB, or write latency you can
feel), the next step is not a rewrite of the app: the per-user buckets are
already keyed by user id, so they move into a `booklit_user_data` table one
`user_id` at a time while `accountsById` and the social graph stay in the
document.

## 5. Operating it

- **Backups**: Supabase's free tier keeps daily backups for 7 days. For a copy
  you own, hit `GET /api/sync` while signed in as a reader (per-reader export),
  or download the document from the Supabase table editor.
- **Cold starts**: Render's free service sleeps after idle. The first request
  after a sleep takes 10–30 s; the clients show a connection state rather than
  a blank screen.
- **Two instances**: the free tier runs one. Do not scale to two until the
  document store is replaced — each instance would keep its own in-memory copy.
- **Health**: `GET /api/health` returns storage mode (`supabase`, `disk`, or
  `memory`), account count, last durable write, and last error. `memory` means
  nothing will be saved — that is the one state to alert on.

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
