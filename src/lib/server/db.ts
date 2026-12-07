import { setDefaultResultOrder } from 'node:dns';
import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import type { ServerDataShape } from './store';
import {
  bucketRecordCount,
  emptyPartitions,
  joinStore,
  splitStore,
  type AccountPartition,
  type BucketPartition,
  type PartitionDiff,
  type SharedPartition,
  type StorePartitions,
} from './partitions';

/**
 * The durable database.
 *
 * A free host recycles its container whenever it sleeps; a folder on that
 * container is not a database. Booklit therefore talks to Postgres when a
 * connection string is present, and creates its own schema on first boot — no
 * SQL to paste, no table to remember:
 *
 *   booklit_accounts   one row per account
 *   booklit_user_data  one row per reader's shelf
 *   booklit_shared     one row for the social graph (feed, tethers, duels)
 *
 * Writes are transactional and only touch the rows that changed, so a reader
 * syncing a book cannot overwrite another reader's year of sessions.
 */

export const ACCOUNTS_TABLE = 'booklit_accounts';
export const USER_DATA_TABLE = 'booklit_user_data';
export const SHARED_TABLE = 'booklit_shared';
export const LEGACY_TABLE = 'booklit_store';
export const ARCHIVE_TABLE = 'booklit_store_archive';
export const SHARED_ROW_ID = 'primary';

export type DurableLayout = 'postgres' | 'supabase-rest' | 'legacy-document';

export interface DurableProvider {
  layout: DurableLayout;
  /** Human-readable, for /api/health and the boot log. */
  describe: string;
  read(): Promise<StorePartitions>;
  apply(diff: PartitionDiff): Promise<void>;
  close(): Promise<void>;
}

export interface SqlResult<T extends QueryResultRow = QueryResultRow> {
  rows: T[];
  rowCount?: number | null;
}

/** The slice of node-postgres this module needs — small enough to fake in tests. */
export interface SqlClient {
  query<T extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]): Promise<SqlResult<T>>;
}

export interface SqlPool extends SqlClient {
  connect(): Promise<PoolClient>;
  end(): Promise<void>;
}

export function databaseUrl(): string | null {
  const url =
    process.env.BOOKLIT_DATABASE_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SUPABASE_DB_URL ||
    '';
  return url.trim() ? url.trim() : null;
}

/**
 * Supabase's newer projects publish `db.<ref>.supabase.co` with an **IPv6-only**
 * DNS record, and a host such as Render cannot open IPv6 sockets. The error that
 * comes back ("connect ENETUNREACH 2a05:….supabase.co:5432") says nothing about
 * the fix, so this translates it into the one sentence that does. Everything
 * here is advice for the operator, never a silent change in behaviour.
 */
export interface ConnectionShape {
  /** A Supabase shared pooler host (IPv4, tenant chosen by the user name). */
  pooled: boolean;
  /** Supabase's direct host (IPv6 unless the project bought the IPv4 add-on). */
  directSupabase: boolean;
  /** The user name as written in the string, minus any password. */
  user: string | null;
  host: string | null;
  /** A pooled user must be `postgres.<project-ref>`, never plain `postgres`. */
  userHasProjectRef: boolean;
  /** The password was never filled in. */
  placeholderPassword: boolean;
  /** An unescaped `@` or `:` in the password, which silently moves the host. */
  unescapedPassword: boolean;
}

export function inspectConnection(raw: string | null | undefined): ConnectionShape {
  const value = (raw ?? '').trim();
  let user: string | null = null;
  let host: string | null = null;
  try {
    const url = new URL(value);
    user = url.username ? decodeURIComponent(url.username) : null;
    host = url.host || null;
  } catch {
    const match = /^[a-z]+:\/\/([^/?#]*)/i.exec(value);
    const authority = match?.[1] ?? '';
    const at = authority.lastIndexOf('@');
    if (at >= 0) {
      const credentials = authority.slice(0, at);
      user = credentials.split(':')[0] || null;
      host = authority.slice(at + 1) || null;
    }
  }
  const authority = /^[a-z]+:\/\/([^/?#]*)/i.exec(value)?.[1] ?? '';
  const beforeAt = authority.includes('@') ? authority.slice(0, authority.lastIndexOf('@')) : '';
  return {
    pooled: /pooler\.supabase\.com/i.test(host ?? value),
    directSupabase: /^db\.[a-z0-9]+\.supabase\.(co|net)/i.test(host ?? ''),
    user,
    host,
    userHasProjectRef: Boolean(user && user.includes('.')),
    placeholderPassword:
      /\[(your[- ]?)?((db|database)[- ]?)?password\]/i.test(value) ||
      /<password>|your-password|YOUR-DATABASE-PASSWORD/i.test(value),
    unescapedPassword:
      (authority.match(/@/g)?.length ?? 0) > 1 || (beforeAt.split(':').length - 1) > 1,
  };
}

/**
 * A public, password-free description of where the data lives. Built from the
 * inspected pieces rather than the raw string, so a value that was pasted as a
 * markdown link still reads as one tidy host in /api/health.
 */
export function describeConnection(connectionString: string | null | undefined): string {
  const shape = inspectConnection(connectionString);
  const host = (shape.host ?? '').replace(/^\[+/, '').replace(/[\])].*$/, '');
  const safe = /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? host : 'configured host';
  return `postgres:${safe}`;
}

export function diagnoseConnection(
  message: string | null | undefined,
  connectionString?: string | null
): string | null {
  const text = (message ?? '').toLowerCase();
  if (!text) return null;
  const shape = inspectConnection(connectionString);
  const { directSupabase, pooled } = shape;

  if (/\]\(|\[https?:|<password>/i.test(connectionString ?? '')) {
    return 'The value contains a link, not a connection string: the host was wrapped in brackets and repeated in parentheses. Copy the Session pooler URI again and delete only the [YOUR-DATABASE-PASSWORD] placeholder, leaving no brackets anywhere.';
  }

  // Checked before the generic password message: on the shared pooler the
  // "password authentication failed for user postgres" error is almost always a
  // user name that is missing its project reference, not a wrong password.
  if (pooled && !shape.userHasProjectRef && /password|28p01|tenant|user/.test(text)) {
    return `The shared pooler needs the user name "postgres.<project-ref>" — yours is "${shape.user ?? 'missing'}". Copy Supabase → Connect → Session pooler again, whole; the user is postgres.grjwq... and the password is the database password.`;
  }
  if (shape.placeholderPassword) {
    return 'The connection string still holds its placeholder password. Replace [YOUR-PASSWORD] with the database password (Dashboard → Settings → Database).';
  }
  if (shape.unescapedPassword) {
    return 'The password contains @ or : characters that are not URL-encoded, which breaks the string. URL-encode it (for example @ becomes %40), or reset the password to letters and digits.';
  }

  if (/enetunreach|ehostunreach|eafnosupport|eaddrnotavail/.test(text)) {
    if (directSupabase && !pooled) {
      return "This host is IPv6-only and this server has no IPv6 route. In Supabase open Connect → Session pooler, copy that URI (aws-0-<region>.pooler.supabase.com, user postgres.<project-ref>) and use it as BOOKLIT_DATABASE_URL.";
    }
    return 'The address cannot be reached from this server — usually an IPv6-only host or a blocked port. Try the pooler/dual-stack connection string your database provider shows.';
  }
  if (/enotfound|eai_again|getaddrinfo/.test(text)) {
    return 'The database host name does not resolve. Copy the connection string again, whole, and make sure the project is not paused.';
  }
  if (/28p01|password authentication|invalid_password|role .* does not exist/.test(text)) {
    return 'The password or user in the connection string is wrong. Reset it in your database dashboard and paste the new string.';
  }
  if (/3d000|database .* does not exist/.test(text)) {
    return 'That database does not exist on this host. The string must end with /postgres.';
  }
  if (/etimedout|econnrefused|timeout expired/.test(text)) {
    return 'The server was not reachable in time: the database may be paused, or the port is blocked. Restore/pause-check the project, then try the pooled port 6543 string.';
  }
  if (/self.signed|certificate|ssl|tls/.test(text)) {
    return 'TLS handshake failed. Keep the string exactly as pasted; for a local Postgres without TLS set BOOKLIT_DB_SSL=0.';
  }
  if (/permission denied|42501|must be owner/.test(text)) {
    return 'This user may not create tables. Use the default "postgres" user string, not a restricted role.';
  }
  return null;
}

/**
 * Prefer IPv4 when a host publishes both records: some hosts (Render included)
 * have no IPv6 egress, and Node would otherwise try the AAAA record first.
 */
function preferIpv4(): void {
  try {
    setDefaultResultOrder('ipv4first');
  } catch {
    // Not fatal: the connection attempt and the diagnosis still work.
  }
}

const SCHEMA_STATEMENTS = [
  `create table if not exists ${ACCOUNTS_TABLE} (
     id text primary key,
     username text not null default '',
     email text,
     google_sub text,
     created_at text not null,
     profile jsonb not null,
     password_salt text not null default '',
     password_hash text not null default '',
     recovery_salt text,
     recovery_hash text,
     recovery_issued_at text,
     email_verified_at text,
     updated_at text not null
   )`,
  `create unique index if not exists ${ACCOUNTS_TABLE}_username_idx
     on ${ACCOUNTS_TABLE} (lower(username)) where username <> ''`,
  `create unique index if not exists ${ACCOUNTS_TABLE}_email_idx
     on ${ACCOUNTS_TABLE} (lower(email)) where email is not null and email <> ''`,
  `create unique index if not exists ${ACCOUNTS_TABLE}_google_idx
     on ${ACCOUNTS_TABLE} (google_sub) where google_sub is not null and google_sub <> ''`,
  `create table if not exists ${USER_DATA_TABLE} (
     user_id text primary key,
     payload jsonb not null,
     records integer not null default 0,
     updated_at text not null
   )`,
  `create table if not exists ${SHARED_TABLE} (
     id text primary key,
     payload jsonb not null,
     updated_at text not null
   )`,
  `create table if not exists ${ARCHIVE_TABLE} (
     id text primary key,
     payload jsonb not null,
     archived_at text not null
   )`,
];

/**
 * Supabase and Render hand out URLs with driver-specific query parameters
 * (`pgbouncer=true`, `supabase=…`, `sslmode=…`). node-postgres rejects options it
 * does not know, so keep the ones it understands and drop the rest — the
 * connection itself is unaffected, and a copied string works either way.
 */
/**
 * Undo the damage that chat clients and markdown renderers do to a copied
 * connection string. People paste what they copied, and what they copied often
 * looks like this:
 *
 *   postgresql://postgres.<ref>:[YOUR-DATABASE-PASSWORD]@[host:5432/postgres](http://host:5432/postgres)
 *
 * The host arrived as a markdown link: brackets around it, the URL again inside
 * parentheses. Postgres then fails with "password authentication failed for user
 * postgres", which blames the wrong thing. Repairing it here means a pasted line
 * works even when the clipboard lied.
 */
export function repairPastedUrl(raw: string): string {
  let value = (raw ?? '').trim();

  // Backticks, quotes and angle brackets added by a copy button or a log.
  value = value.replace(/^[`'"<\s]+|[`'"\s]+$/g, '');
  if (value.startsWith('<') && value.endsWith('>')) value = value.slice(1, -1);

  // A markdown link wraps the real address: keep everything before `](`.
  const linkTail = value.indexOf('](');
  if (linkTail >= 0) value = value.slice(0, linkTail);
  value = value.replace(/\)+(?=\s*$)/, '');

  // A whole-line markdown autolink: [postgresql://…](postgresql://…)
  const autolink = /^\[([a-z+]+:\/\/[^\]]+)\]/i.exec(value);
  if (autolink) value = autolink[1];

  // A password pasted still wrapped in placeholder brackets: `:[example123]@`.
  // Brackets are never part of the password the dashboard asks for, so drop them
  // and escape anything that would otherwise break the authority.
  value = value.replace(/:\[([^\]@/]+)\]@/, (_m, password: string) => {
    const escaped = password.replace(/[@/?#:]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
    return `:${escaped}@`;
  });

  // Brackets left around a hostname (legal only for IPv6 literals).
  value = value.replace(/@\[([^\]]+)\]/g, (_m, host: string) =>
    /^[0-9a-f:.]+$/i.test(host) ? `@[${host}]` : `@${host}`
  );
  // …and the case where the closing bracket was eaten by the markdown link, so
  // only an opening bracket is left in front of a hostname.
  value = value.replace(/@\[((?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/[^\s]*)?)/gi, '@$1');
  if (/^(postgres(ql)?|postgres):\/\/[^@/]*@\[?/.test(value)) {
    value = value.replace(/\[([a-z0-9.-]+\.(supabase\.(co|com)|com|net|io|internal|localhost)(:\d+)?(\/[^\]]*)?)\]/gi, '$1');
  }

  // Trailing punctuation picked up from a sentence.
  value = value.replace(/[),.;]+$/, '');
  return value.trim();
}

export function sanitizeConnectionString(raw: string): string {
  const repaired = repairPastedUrl(raw);
  // Keep an unfilled placeholder readable in errors instead of percent-encoding it.
  if (inspectConnection(repaired).placeholderPassword) return repaired;
  try {
    const url = new URL(repaired);
    const drop = ['pgbouncer', 'supabase', 'connection_limit', 'schema', 'sslmode', 'ssl'];
    for (const key of drop) url.searchParams.delete(key);
    const keep = url.searchParams.toString();
    url.search = keep ? `?${keep}` : '';
    return url.toString();
  } catch {
    return repaired;
  }
}

function sslFor(connectionString: string): { rejectUnauthorized: boolean } | undefined {
  if (process.env.BOOKLIT_DB_SSL === '0' || process.env.BOOKLIT_DB_SSL === 'false') return undefined;
  if (/localhost|127\.0\.0\.1|::1/.test(connectionString)) return undefined;
  // Supabase, Render and most managed Postgres terminate TLS with a CA chain
  // node-postgres does not ship; the connection is still encrypted.
  return { rejectUnauthorized: false };
}

interface AccountRow {
  id: string;
  username: string;
  email: string | null;
  google_sub: string | null;
  created_at: string;
  profile: unknown;
  password_salt: string;
  password_hash: string;
  recovery_salt: string | null;
  recovery_hash: string | null;
  recovery_issued_at: string | null;
  email_verified_at: string | null;
  updated_at: string;
}

interface BucketRow {
  user_id: string;
  payload: unknown;
  records: number;
  updated_at: string;
}

interface SharedRow {
  id: string;
  payload: unknown;
  updated_at: string;
}

function accountFromRow(row: AccountRow): AccountPartition {
  return {
    id: row.id,
    username: row.username ?? '',
    email: row.email ?? null,
    google_sub: row.google_sub ?? null,
    created_at: row.created_at,
    profile: row.profile as AccountPartition['profile'],
    passwordSalt: row.password_salt ?? '',
    passwordHash: row.password_hash ?? '',
    recoverySalt: row.recovery_salt ?? null,
    recoveryHash: row.recovery_hash ?? null,
    recoveryIssuedAt: row.recovery_issued_at ?? null,
    emailVerifiedAt: row.email_verified_at ?? null,
    updated_at: row.updated_at,
  };
}

function bucketFromRow(row: BucketRow): BucketPartition {
  const payload = row.payload as BucketPartition['payload'];
  return {
    user_id: row.user_id,
    payload,
    records: typeof row.records === 'number' ? row.records : bucketRecordCount(payload),
    updated_at: row.updated_at,
  };
}

export class PostgresProvider implements DurableProvider {
  readonly layout: DurableLayout = 'postgres';
  readonly describe: string;

  private readonly client: SqlClient;
  private readonly pool: SqlPool | null;
  private schemaReady: Promise<void> | null = null;

  constructor(private readonly client_: SqlClient, pool: SqlPool | null, describe: string) {
    this.client = client_;
    this.pool = pool;
    this.describe = describe;
  }

  static fromConnectionString(rawConnectionString: string): PostgresProvider {
    preferIpv4();
    const connectionString = sanitizeConnectionString(rawConnectionString);
    const pool = new Pool({
      connectionString,
      ssl: sslFor(connectionString),
      max: Number(process.env.BOOKLIT_DB_POOL ?? 4),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      application_name: 'booklit',
    }) as unknown as SqlPool;
    return new PostgresProvider(pool, pool, describeConnection(connectionString));
  }

  private async ensureSchema(): Promise<void> {
    if (!this.schemaReady) {
      this.schemaReady = (async () => {
        for (const statement of SCHEMA_STATEMENTS) {
          await this.client.query(statement);
        }
      })().catch((err) => {
        this.schemaReady = null;
        throw err;
      });
    }
    return this.schemaReady;
  }

  async read(): Promise<StorePartitions> {
    await this.ensureSchema();

    const accounts: Record<string, AccountPartition> = {};
    const buckets: Record<string, BucketPartition> = {};

    const accountRows = await this.client.query<AccountRow>(
      `select id, username, email, google_sub, created_at, profile, password_salt, password_hash,
              recovery_salt, recovery_hash, recovery_issued_at, email_verified_at, updated_at
         from ${ACCOUNTS_TABLE}`
    );
    for (const row of accountRows.rows) accounts[row.id] = accountFromRow(row);

    const bucketRows = await this.client.query<BucketRow>(
      `select user_id, payload, records, updated_at from ${USER_DATA_TABLE}`
    );
    for (const row of bucketRows.rows) buckets[row.user_id] = bucketFromRow(row);

    const sharedRows = await this.client.query<SharedRow>(
      `select id, payload, updated_at from ${SHARED_TABLE} where id = $1`,
      [SHARED_ROW_ID]
    );
    const sharedRow = sharedRows.rows[0];
    const shared: SharedPartition = sharedRow
      ? ({ ...(sharedRow.payload as SharedPartition), updatedAt: sharedRow.updated_at } as SharedPartition)
      : emptyPartitions().shared;

    const parts: StorePartitions = { accounts, buckets, shared };

    // A database created before v1.4 kept one document row. Import it once,
    // into rows, and archive the original — never delete a reader's history to
    // "finish" a migration.
    if (Object.keys(accounts).length === 0) {
      const imported = await this.importLegacyDocument();
      if (imported) return imported;
    }

    return parts;
  }

  private async importLegacyDocument(): Promise<StorePartitions | null> {
    try {
      const legacy = await this.client.query<{ payload: unknown }>(
        `select payload from ${LEGACY_TABLE} where id = $1`,
        [SHARED_ROW_ID]
      );
      const payload = legacy.rows[0]?.payload as Partial<ServerDataShape> | undefined;
      if (!payload || typeof payload !== 'object') return null;
      const store = payload as ServerDataShape;
      if (!store.accountsById || Object.keys(store.accountsById).length === 0) return null;

      const parts = splitStore(store);
      await this.apply({
        accountUpserts: Object.values(parts.accounts),
        accountDeletes: [],
        bucketUpserts: Object.values(parts.buckets),
        bucketDeletes: [],
        shared: parts.shared,
      });
      await this.client.query(
        `insert into ${ARCHIVE_TABLE} (id, payload, archived_at) values ($1, $2::jsonb, $3)
           on conflict (id) do update set payload = excluded.payload, archived_at = excluded.archived_at`,
        [SHARED_ROW_ID, JSON.stringify(payload), new Date().toISOString()]
      );
      return parts;
    } catch {
      // No legacy table, or no permission to read it: nothing to import.
      return null;
    }
  }

  async apply(diff: PartitionDiff): Promise<void> {
    await this.ensureSchema();
    const statements: Array<() => Promise<unknown>> = [];

    for (const account of diff.accountUpserts) {
      statements.push(() =>
        this.client.query(
          `insert into ${ACCOUNTS_TABLE}
             (id, username, email, google_sub, created_at, profile, password_salt, password_hash,
              recovery_salt, recovery_hash, recovery_issued_at, email_verified_at, updated_at)
           values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13)
           on conflict (id) do update set
             username = excluded.username,
             email = excluded.email,
             google_sub = excluded.google_sub,
             created_at = excluded.created_at,
             profile = excluded.profile,
             password_salt = excluded.password_salt,
             password_hash = excluded.password_hash,
             recovery_salt = excluded.recovery_salt,
             recovery_hash = excluded.recovery_hash,
             recovery_issued_at = excluded.recovery_issued_at,
             email_verified_at = excluded.email_verified_at,
             updated_at = excluded.updated_at`,
          [
            account.id,
            account.username,
            account.email,
            account.google_sub,
            account.created_at,
            JSON.stringify(account.profile ?? {}),
            account.passwordSalt,
            account.passwordHash,
            account.recoverySalt,
            account.recoveryHash,
            account.recoveryIssuedAt,
            account.emailVerifiedAt,
            account.updated_at,
          ]
        )
      );
    }

    for (const bucket of diff.bucketUpserts) {
      statements.push(() =>
        this.client.query(
          // Conditional on the row timestamp: a second instance holding a stale
          // copy of this reader's shelf cannot overwrite a newer one.
          `insert into ${USER_DATA_TABLE} (user_id, payload, records, updated_at)
           values ($1,$2::jsonb,$3,$4)
           on conflict (user_id) do update set
             payload = excluded.payload,
             records = excluded.records,
             updated_at = excluded.updated_at
           where ${USER_DATA_TABLE}.updated_at <= excluded.updated_at`,
          [bucket.user_id, JSON.stringify(bucket.payload), bucket.records, bucket.updated_at]
        )
      );
    }

    if (diff.shared) {
      statements.push(() =>
        this.client.query(
          `insert into ${SHARED_TABLE} (id, payload, updated_at) values ($1,$2::jsonb,$3)
             on conflict (id) do update set payload = excluded.payload, updated_at = excluded.updated_at
           where ${SHARED_TABLE}.updated_at <= excluded.updated_at`,
          [SHARED_ROW_ID, JSON.stringify(diff.shared), diff.shared!.updatedAt]
        )
      );
    }

    for (const id of diff.accountDeletes) {
      statements.push(() => this.client.query(`delete from ${ACCOUNTS_TABLE} where id = $1`, [id]));
    }
    for (const id of diff.bucketDeletes) {
      statements.push(() => this.client.query(`delete from ${USER_DATA_TABLE} where user_id = $1`, [id]));
    }

    if (statements.length === 0) return;

    if (this.pool) {
      const connection = await this.pool.connect();
      try {
        await connection.query('begin');
        for (const run of statements) await run();
        await connection.query('commit');
      } catch (err) {
        try {
          await connection.query('rollback');
        } catch {
          // The connection is already gone; the transaction died with it.
        }
        throw err;
      } finally {
        connection.release();
      }
      return;
    }

    for (const run of statements) await run();
  }

  async close(): Promise<void> {
    if (this.pool) await this.pool.end();
  }
}

/** Read the whole database as one document (used by migrations and db:report). */
export async function readDocumentFromProvider(provider: DurableProvider): Promise<ServerDataShape> {
  return joinStore(await provider.read());
}

let cached: DurableProvider | null | undefined;

/** The configured provider, or null when this deployment has no database. */
export function durableProvider(): DurableProvider | null {
  if (cached !== undefined) return cached;
  const url = databaseUrl();
  cached = url ? PostgresProvider.fromConnectionString(url) : null;
  return cached;
}

/** Tests and scripts point this at a fake database. */
export function setDurableProviderForTests(provider: DurableProvider | null | undefined): void {
  cached = provider;
}
