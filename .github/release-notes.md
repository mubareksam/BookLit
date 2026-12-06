# Booklit v1.4.0 — the database that does not forget

## What was wrong

Accounts were disappearing after a session of inactivity. Nothing was wrong with
the accounts: the free host sleeps, recycles its container, and takes the local
file with it. Everything lived in **one JSON document in one database row**, so
on top of that, every write rewrote the whole thing — two writes racing, or one
cold process starting from an empty copy, replaced *everybody's* data with what
it happened to know about.

## What it is now

**One row per reader, written transactionally.**

| Table | Row | Written when |
| --- | --- | --- |
| `booklit_accounts` | one per account — profile, credentials, Google subject | that account changes |
| `booklit_user_data` | one per reader — books, sessions, notes, TBR, totals | that reader syncs |
| `booklit_shared` | one — feed, tethers, sparks, duels, challenges | someone is social |
| `booklit_store_archive` | the old document, kept | once, during migration |

Writes are diffs inside a transaction: adding a session writes one reader's row,
not the database. The row timestamp makes a stale copy lose to a newer one, so a
second instance can no longer clobber a fresher shelf. The lookup indexes
(email → id, username → id, Google subject → id) are rebuilt from the account
rows themselves, so signing in never depends on a side file that can drift.

**Three rules, each answering a failure that actually happened**

1. **Read before write.** If the database cannot be reached, the server keeps
   serving its last known copy and *refuses to write to it*. A container that
   wakes up blind can no longer empty the database.
2. **The guard.** A write that would delete an account, or shrink a shelf, is
   refused and the fuller revision is kept — unless the caller is the account
   deletion path itself. `restoredAccounts` in `/api/health` counts the times it
   saved a reader.
3. **Retry, never drop.** A failed write stays queued and retries; nothing is
   thrown away because a request timed out.

**It says so out loud.** `GET /api/health` now reports `layout`, `durable`,
`dataLossRisk`, `writesBlocked`, `pendingChanges` and `restoredAccounts`, and the
boot log names the database it found. Profile → *Account & Data Storage* shows the
same thing to the reader, in the app's own ink instead of a green badge.

**Set-up is one variable.** Copy the connection string from Supabase and set
`BOOKLIT_DATABASE_URL`. On first boot Booklit creates its own tables, imports any
legacy `booklit_store` document into rows, and archives the original — nothing is
deleted to "complete" a migration.

## Proven, not assumed

`npm test` now includes `scripts/verify-db.ts`, which runs against a real
Postgres engine (pg-mem), not a mock — 22 checks:

- 200 accounts and 200 shelves are written, the working directory is **deleted**
  to simulate a recycled container, and all 200 accounts and shelves come back,
  with sign-in working for the last reader;
- one reader syncing leaves every other reader's row byte-identical;
- an empty process' write cannot delete an account, and an emptied shelf is
  replaced by the fuller one;
- a stale copy loses to a newer shelf (conditional row write);
- an unreachable database refuses writes and marks the process blind — a signup
  fails loudly instead of pretending;
- a legacy document is imported once, archived, and never deleted;
- a deliberate account deletion removes exactly one account row and its shelf.

## Install

| Platform | File | Notes |
| --- | --- | --- |
| Android | `Booklit-Android.apk` | Sideload; Android warns because it is debug-signed |
| Windows | `Booklit-Windows-Setup.exe` | Per-user install, `{localappdata}\Programs\Booklit` |
| Windows portable | `Booklit-Windows-Portable.zip` | Unzip and run, no install |
| iPhone / iPad | the website | Safari → Share → Add to Home Screen |
| Web | your deployed URL | Full experience |

The clients are unchanged in behaviour (v1.3's honest sessions, notes, piles,
reader profiles and dark stock). They point at the same server, whose storage is
now a database.

## One thing to do on the server

Set `BOOKLIT_DATABASE_URL` in Render (Supabase → Project settings → Database →
Connection string), then redeploy. Until then `/api/health` reports
`dataLossRisk: true`, which is the honest answer: the free tier will eventually
erase whatever is not in a database.

Still true, still stated: APK is debug-signed, Windows builds are unsigned, only
a live page scan makes a session *verified*, and the Windows client does not yet
have the arena or analytics screens.
