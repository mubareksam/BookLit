# Set up the database — 10 minutes, once

Booklit now keeps every reader as its own row in Postgres. Until a database is
connected, the free host deletes everything when it sleeps. This page is the
whole setup, in order, with the exact words you should see.

You need: a browser, a free Supabase account, and access to your Render service.
No coding, no SQL to paste (the server creates its own tables).

---

## Step 1 — Create the Supabase project

1. Open **https://supabase.com** → **Start your project** → sign in with GitHub or email.
2. **New project**.
3. Fill three fields:
   - **Name**: `booklit`
   - **Database Password**: click **Generate a password**, then **copy it into a note**.
     You will paste it in step 3. If it is lost, it can be reset — it is not lost data.
   - **Region**: choose the one closest to your readers (for Addis Ababa, any EU
     region is fine — `Frankfurt` or `eu-central-1`).
4. **Create new project** and wait about two minutes until the dashboard opens.

> Free projects pause after a week with no activity. Your app queries the database
> on every request, so while Booklit is being used it stays awake. If it ever
> pauses, one click on **Restore** in Supabase brings it back; nothing is lost.

---

## Step 2 — Copy the connection string

In the Supabase project:

1. Click **Connect** (top of the page).
2. Choose the tab **Connection string** → **URI**.
3. Choose the **Session pooler** tab (not "Direct connection"). It shows:

```
postgresql://postgres.abcdefghijkl:PASSWORD@aws-0-eu-central-1.pooler.supabase.com:5432/postgres
```

4. Press **Copy** and change **one thing**: the `[YOUR-PASSWORD]` placeholder, in
   place, to the password you saved in step 1. Everything else on that line —
   the `postgres.<project-ref>` user, the `aws-1` host, the port — belongs to
   Supabase and must stay exactly as copied. Keep the `postgres.abcdefghijkl` user name as it
   is — that dotted form is what the pooler expects, and it must belong to the same
   host you copied. The `aws-0` part may be a different number: copy the whole
   host, never rebuild it from memory.

### Why the pooler, and not the direct string

| String | Works from Render? |
| --- | --- |
| **Session pooler** — `aws-0-…pooler.supabase.com:5432` | **Yes. Use this.** |
| Transaction pooler — `…pooler.supabase.com:6543` | Yes, also fine |
| Direct — `db.….supabase.co:5432` | **No.** On new projects that host is IPv6-only, and Render has no IPv6 — the error is `connect ENETUNREACH 2a05:…` |

If you already used the direct string and `/api/health` says `writesBlocked`, this
is the cause; switch to the Session pooler string and save again.

Nothing else from Supabase is needed — no keys, no SQL, no tables.

---

## Step 3 — Put it in Render

1. Open **https://dashboard.render.com** → your **booklit** service.
2. Left menu → **Environment**.
3. **Add Environment Variable**:
   - **Key**: `BOOKLIT_DATABASE_URL`
   - **Value**: the full string from step 2 (`postgresql://…`)
4. **Save Changes**. Render redeploys by itself (about 2 minutes).

> Any other Node host works the same way: set `BOOKLIT_DATABASE_URL` in its
> environment and restart. Heroku, Fly, a VPS, Docker — same variable.

Do not put this string in the app, in a screenshot, or in a GitHub file. It is the
key to the database.

---

## Step 4 — Check it worked

Open this in your browser, with your own address:

```
https://booklit-ozp0.onrender.com/api/health
```

You want to see:

```json
"storage": {
  "layout": "postgres",
  "durable": true,
  "dataLossRisk": false,
  "writesBlocked": false
}
```

- `durable: true` + `dataLossRisk: false` → **you are done.** Accounts will now
  survive restarts.
- `dataLossRisk: true` → the variable is not set on the service you are looking
  at, or the redeploy has not finished. Check step 3 again.
- `writesBlocked: true` → the variable is set but the server cannot reach the
  database. Read `hint`: it is a full sentence naming the fix, and
  `blockedReason` holds the raw socket error underneath it.

The first request after a change may take 20–30 seconds while the free instance
wakes up. That is expected.

Render's **Logs** tab should also contain one line:

```
[booklit] database ready (0 accounts, 0 shelves).
```

The first time it runs on a fresh database the tables are created automatically —
`booklit_accounts`, `booklit_user_data`, `booklit_shared`, `booklit_store_archive`.
You can see them in Supabase → **Table editor**.

---

## Step 5 — Prove it (the test that matters)

1. On the website, **create a new account**, add one book, log one session.
2. Wait 20–30 minutes without touching the site, so the free instance sleeps.
3. Come back, reload, **sign in with that account**.

The book and the session must still be there. Before v1.4 they would not be.

---

## Step 6 — Optional: check from a terminal

If you have Node on your computer, this prints the same diagnosis without Render:

```bash
BOOKLIT_DATABASE_URL="postgresql://…" npm run db:check
```

```
Connecting to db.abcdefghijkl.supabase.co …
✓ Connected. Tables exist and were read.
  accounts: 3
  shelves:  3 (41 records)
  feed:     12 events
```

It only creates missing tables and reads — it never touches existing readers.

---

## If something is wrong

| What you see | What it means | What to do |
| --- | --- | --- |
| `dataLossRisk: true` | No database configured on that service | Step 3; make sure the key is exactly `BOOKLIT_DATABASE_URL` |
| `writesBlocked: true` | Database unreachable from the server | Read the `blockedReason` value next to it |
| `password authentication failed for user "postgres"` **on the pooler** | The user name is missing its project reference | User must be `postgres.<project-ref>`, not `postgres` |
| `password authentication failed` with the right user name | The password is wrong, or was never replaced | Supabase → Settings → Database → **Reset database password**, then paste the new password |
| `[YOUR-PASSWORD]` still in the value | The placeholder was never replaced | Replace only the placeholder, keep the rest of the line |
| Password has `@` or `:` | Those characters must be URL-encoded (`@` → `%40`) | Encode it, or reset to a letters-and-digits password |
| The value contains `](http…` or `[host]` | You copied a **link**, not the string: the host was wrapped in brackets and repeated in parentheses | Copy the URI again; leave no brackets except around the password you delete |
| `ENETUNREACH`, `2a05:…` | You used the direct `db.…supabase.co` string, which is IPv6-only | Use the **Session pooler** string (step 2) |
| `getaddrinfo ENOTFOUND` | The host in the string is wrong or truncated | Copy the URI again, whole line |
| `Tenant or user not found` | Pooler host and `postgres.<ref>` user come from different projects or regions | Copy the Session pooler string again in one piece |
| `timeout` / `ETIMEDOUT` | Port 5432 blocked from the host | Use the port **6543** pooler string |
| Sign-up says *"could not be saved to the database"* | The server cannot write | Same fix as `writesBlocked`; the account was **not** created, so nothing is half-saved |
| Render sleeps and the first page is slow | Normal on the free plan | Nothing to fix; data is in Postgres, not the container |

If the project was paused in Supabase, the message is a connection error and the
fix is **Restore** in the Supabase dashboard.

---

## What you can delete, and what you must not

- **Safe**: redeploying, restarting, scaling the Render service, clearing Render's
  disk if you ever attach one, deleting `.data/` on your laptop.
- **Safe**: `npm run build`, any deploy from `main`.
- **Not safe**: dropping the four `booklit_*` tables in Supabase, or deleting the
  Supabase project. That is the database — nothing else holds a copy.
- Deleting an account from **Settings → Delete Account** is the one deliberate way
  a reader's rows are removed; it is also the only write the data guard allows to
  delete accounts.

Backups: Supabase's free tier keeps daily backups for 7 days. The old single-document
store, if you had one, is kept in `booklit_store_archive` after the migration.
