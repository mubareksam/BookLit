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
import {
  ACCOUNTS_TABLE,
  ARCHIVE_TABLE,
  LEGACY_TABLE,
  SHARED_ROW_ID,
  SHARED_TABLE,
  USER_DATA_TABLE,
  type DurableLayout,
  type DurableProvider,
} from './db';

/**
 * Supabase over its REST API, for deployments that have a URL and a service key
 * but no direct Postgres connection string.
 *
 * Two layouts are supported, and the app picks one at runtime:
 *
 *   - **partitioned** (v1.4+): the three tables in `db.ts`. Small writes, one row
 *     per reader, no whole-database rewrites.
 *   - **legacy document**: the original `booklit_store` row. Still readable and
 *     writable, so an existing deployment keeps working until the tables exist —
 *     but it is no longer the recommended layout, because one row is one point
 *     of failure.
 *
 * Creating the tables needs one SQL statement run once in the Supabase editor;
 * `docs/DEPLOYMENT.md` has it, and the boot log says which layout is in use.
 */

interface RestConfig {
  url: string;
  key: string;
}

function restConfig(): RestConfig | null {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_KEY ||
    '';
  if (!url || !key) return null;
  return { url, key };
}

export function hasRestConfig(): boolean {
  return restConfig() !== null;
}

function headers(config: RestConfig, extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: config.key,
    Authorization: `Bearer ${config.key}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

function isMissingTable(status: number, body: string): boolean {
  if (status === 404) return true;
  // PostgREST: PGRST205 "Could not find the table", Postgres: 42P01 undefined_table
  return /PGRST205|42P01|does not exist|Could not find the table/i.test(body);
}

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  try {
    return (text ? JSON.parse(text) : []) as T;
  } catch {
    return [] as unknown as T;
  }
}

export class SupabaseRestProvider implements DurableProvider {
  readonly describe: string;
  private mode: 'partitioned' | 'legacy' | null = null;
  /** Last document seen in legacy mode, so a diff can be folded back into it. */
  private legacyDocument: ServerDataShape | null = null;

  constructor(private readonly config: RestConfig) {
    this.describe = `supabase-rest:${new URL(config.url).host}`;
  }

  get layout(): DurableLayout {
    return this.mode === 'legacy' ? 'legacy-document' : 'supabase-rest';
  }

  private async tableExists(table: string): Promise<boolean> {
    const res = await fetch(`${this.config.url}/rest/v1/${table}?select=id&limit=1`, {
      headers: headers(this.config),
      cache: 'no-store',
    });
    if (res.ok) return true;
    const body = await res.text();
    if (isMissingTable(res.status, body)) return false;
    throw new Error(`Supabase could not read ${table} (${res.status}).`);
  }

  private async detectMode(): Promise<'partitioned' | 'legacy'> {
    if (this.mode) return this.mode;
    if (await this.tableExists(ACCOUNTS_TABLE)) {
      this.mode = 'partitioned';
    } else {
      this.mode = 'legacy';
    }
    return this.mode;
  }

  async read(): Promise<StorePartitions> {
    const mode = await this.detectMode();
    if (mode === 'legacy') return this.readLegacy();

    const [accountRows, bucketRows, sharedRows] = await Promise.all([
      this.getAll<Record<string, unknown>>(ACCOUNTS_TABLE),
      this.getAll<Record<string, unknown>>(USER_DATA_TABLE),
      this.getAll<Record<string, unknown>>(SHARED_TABLE),
    ]);

    const accounts: Record<string, AccountPartition> = {};
    for (const row of accountRows) {
      const id = String(row.id ?? '');
      if (!id) continue;
      accounts[id] = {
        id,
        username: String(row.username ?? ''),
        email: (row.email as string | null) ?? null,
        google_sub: (row.google_sub as string | null) ?? null,
        created_at: String(row.created_at ?? new Date().toISOString()),
        profile: row.profile as AccountPartition['profile'],
        passwordSalt: String(row.password_salt ?? ''),
        passwordHash: String(row.password_hash ?? ''),
        recoverySalt: (row.recovery_salt as string | null) ?? null,
        recoveryHash: (row.recovery_hash as string | null) ?? null,
        recoveryIssuedAt: (row.recovery_issued_at as string | null) ?? null,
        emailVerifiedAt: (row.email_verified_at as string | null) ?? null,
        updated_at: String(row.updated_at ?? new Date().toISOString()),
      };
    }

    const buckets: Record<string, BucketPartition> = {};
    for (const row of bucketRows) {
      const userId = String(row.user_id ?? '');
      if (!userId) continue;
      const payload = row.payload as BucketPartition['payload'];
      buckets[userId] = {
        user_id: userId,
        payload,
        records: typeof row.records === 'number' ? row.records : bucketRecordCount(payload),
        updated_at: String(row.updated_at ?? new Date().toISOString()),
      };
    }

    const sharedRow = sharedRows.find((row) => row.id === SHARED_ROW_ID);
    const shared: SharedPartition = sharedRow
      ? ({ ...(sharedRow.payload as SharedPartition), updatedAt: String(sharedRow.updated_at ?? '') } as SharedPartition)
      : emptyPartitions().shared;

    const parts: StorePartitions = { accounts, buckets, shared };

    if (Object.keys(accounts).length === 0 && (await this.tableExists(LEGACY_TABLE))) {
      const legacy = await this.readLegacy();
      if (Object.keys(legacy.accounts).length > 0) {
        // Import once, then archive the document. Nothing is deleted.
        await this.apply({
          accountUpserts: Object.values(legacy.accounts),
          accountDeletes: [],
          bucketUpserts: Object.values(legacy.buckets),
          bucketDeletes: [],
          shared: legacy.shared,
        });
        return legacy;
      }
    }

    return parts;
  }

  private async getAll<T>(table: string): Promise<T[]> {
    const res = await fetch(`${this.config.url}/rest/v1/${table}?select=*&limit=5000`, {
      headers: headers(this.config),
      cache: 'no-store',
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Supabase could not read ${table} (${res.status}): ${body.slice(0, 120)}`);
    }
    return readJson<T[]>(res);
  }

  private async readLegacy(): Promise<StorePartitions> {
    this.mode = 'legacy';
    const res = await fetch(
      `${this.config.url}/rest/v1/${LEGACY_TABLE}?id=eq.${SHARED_ROW_ID}&select=payload`,
      { headers: headers(this.config), cache: 'no-store' }
    );
    if (!res.ok) {
      const body = await res.text();
      if (isMissingTable(res.status, body)) {
        throw new Error(
          `No Booklit tables exist in Supabase. Run the schema in docs/DEPLOYMENT.md (or set BOOKLIT_DATABASE_URL).`
        );
      }
      throw new Error(`Supabase could not read ${LEGACY_TABLE} (${res.status}).`);
    }
    const rows = await res.json().catch(() => []);
    const payload = (Array.isArray(rows) ? rows[0]?.payload : null) as Partial<ServerDataShape> | null;
    const store = payload as ServerDataShape | null;
    if (!store || typeof store !== 'object') {
      this.legacyDocument = null;
      return emptyPartitions();
    }
    this.legacyDocument = store;
    return splitStore(store);
  }

  async apply(diff: PartitionDiff): Promise<void> {
    const mode = await this.detectMode();
    if (mode === 'legacy') return this.applyLegacy(diff);

    const upsert = async (table: string, rows: unknown[], conflict: string) => {
      if (!rows.length) return;
      const res = await fetch(`${this.config.url}/rest/v1/${table}`, {
        method: 'POST',
        headers: headers(this.config, {
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify(rows),
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`Supabase write to ${table} failed (${res.status}): ${(await res.text()).slice(0, 140)}`);
      }
      void conflict;
    };

    const remove = async (table: string, column: string, ids: string[]) => {
      if (!ids.length) return;
      const list = ids.map((id) => `"${id}"`).join(',');
      const res = await fetch(
        `${this.config.url}/rest/v1/${table}?${column}=in.(${encodeURIComponent(list)})`,
        { method: 'DELETE', headers: headers(this.config, { Prefer: 'return=minimal' }), cache: 'no-store' }
      );
      if (!res.ok) {
        throw new Error(`Supabase delete on ${table} failed (${res.status}).`);
      }
    };

    // Accounts and shelves are independent rows: one reader's sync cannot
    // rewrite another's shelf, and an empty bucket cannot blank a full one.
    await upsert(
      ACCOUNTS_TABLE,
      diff.accountUpserts.map((account) => ({
        id: account.id,
        username: account.username,
        email: account.email,
        google_sub: account.google_sub,
        created_at: account.created_at,
        profile: account.profile,
        password_salt: account.passwordSalt,
        password_hash: account.passwordHash,
        recovery_salt: account.recoverySalt,
        recovery_hash: account.recoveryHash,
        recovery_issued_at: account.recoveryIssuedAt,
        email_verified_at: account.emailVerifiedAt,
        updated_at: account.updated_at,
      })),
      'id'
    );

    await upsert(
      USER_DATA_TABLE,
      diff.bucketUpserts.map((bucket) => ({
        user_id: bucket.user_id,
        payload: bucket.payload,
        records: bucket.records,
        updated_at: bucket.updated_at,
      })),
      'user_id'
    );

    if (diff.shared) {
      await upsert(
        SHARED_TABLE,
        [{ id: SHARED_ROW_ID, payload: diff.shared, updated_at: diff.shared.updatedAt }],
        'id'
      );
    }

    await remove(ACCOUNTS_TABLE, 'id', diff.accountDeletes);
    await remove(USER_DATA_TABLE, 'user_id', diff.bucketDeletes);
  }

  private async applyLegacy(diff: PartitionDiff): Promise<void> {
    const base: ServerDataShape =
      this.legacyDocument ??
      ({
        accountsById: {},
        accountIdByEmail: {},
        accountIdByUsername: {},
        accountIdByGoogleSub: {},
        passwordResets: {},
        usersData: {},
        liveWatchRooms: {},
        challenges: {},
        duels: {},
        followsByUserId: {},
        sparksByEventId: {},
        activityFeed: [],
      } as unknown as ServerDataShape);

    const parts = splitStore(base);
    for (const account of diff.accountUpserts) parts.accounts[account.id] = account;
    for (const id of diff.accountDeletes) delete parts.accounts[id];
    for (const bucket of diff.bucketUpserts) parts.buckets[bucket.user_id] = bucket;
    for (const id of diff.bucketDeletes) delete parts.buckets[id];
    if (diff.shared) parts.shared = diff.shared;

    const document = joinStore(parts);
    const res = await fetch(`${this.config.url}/rest/v1/${LEGACY_TABLE}`, {
      method: 'POST',
      headers: headers(this.config, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify([{ id: SHARED_ROW_ID, payload: document, updated_at: new Date().toISOString() }]),
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`Supabase write failed (${res.status}): ${(await res.text()).slice(0, 140)}`);
    }
    this.legacyDocument = document;

    // Keep a copy of the document in the archive table when it exists, so an
    // upgraded database always has the original snapshot to fall back on.
    try {
      await fetch(`${this.config.url}/rest/v1/${ARCHIVE_TABLE}`, {
        method: 'POST',
        headers: headers(this.config, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify([{ id: SHARED_ROW_ID, payload: document, archived_at: new Date().toISOString() }]),
        cache: 'no-store',
      });
    } catch {
      // Archive is a courtesy, never a requirement for a write to count.
    }
  }

  async close(): Promise<void> {
    // Stateless over HTTP.
  }
}

export function createRestProvider(): SupabaseRestProvider | null {
  const config = restConfig();
  return config ? new SupabaseRestProvider(config) : null;
}
