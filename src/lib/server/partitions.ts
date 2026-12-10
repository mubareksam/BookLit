import type { UserProfile } from '../types';
import type { ServerDataShape, StoredAccountRecord, UserCloudBucket } from './store';

/**
 * The database, in pieces.
 *
 * Booklit used to keep every account, tether, spark, duel and cloud snapshot in
 * one JSON document, stored in one Postgres row. That is why readers lost their
 * shelves: every mutation rewrote the whole document, so two writes racing — or
 * one process starting from a cold, empty copy — replaced *everybody's* data
 * with a document that only knew about a few of them. A single row is also a
 * single point of failure: if the row is emptied, nothing is left to restore
 * from.
 *
 * So the document becomes rows:
 *
 *   booklit_accounts    one row per account — credentials, profile, identity
 *   booklit_user_data   one row per reader — books, sessions, notes, TBR
 *   booklit_shared      one row — the social graph, challenges, duels, feed
 *
 * A write now touches the rows it actually changed. One reader syncing their
 * phone cannot overwrite another reader's sessions, an empty bucket cannot
 * erase a full one, and the lookup indexes (email → id, username → id, Google
 * subject → id) are rebuilt from the account rows, so signing in never depends
 * on a separate index that could drift or be wiped.
 *
 * This module is pure data: splitting, joining, merging, diffing and the guard
 * that refuses to delete a reader. Keeping it free of I/O is what lets the
 * invariants be tested without a database.
 */

export interface AccountPartition {
  id: string;
  username: string;
  email: string | null;
  google_sub: string | null;
  /** ISO string; the account's own creation time, not the row's. */
  created_at: string;
  profile: UserProfile;
  passwordSalt: string;
  passwordHash: string;
  recoverySalt: string | null;
  recoveryHash: string | null;
  recoveryIssuedAt: string | null;
  emailVerifiedAt: string | null;
  /** Row-level: when this partition was last written. */
  updated_at: string;
}

export interface BucketPartition {
  user_id: string;
  payload: UserCloudBucket;
  /** How many books/sessions/notes this bucket holds — used to spot an empty overwrite. */
  records: number;
  updated_at: string;
}

export interface SharedPartition {
  passwordResets: ServerDataShape['passwordResets'];
  liveWatchRooms: ServerDataShape['liveWatchRooms'];
  challenges: ServerDataShape['challenges'];
  duels: ServerDataShape['duels'];
  followsByUserId: ServerDataShape['followsByUserId'];
  sparksByEventId: ServerDataShape['sparksByEventId'];
  activityFeed: ServerDataShape['activityFeed'];
  /** Partial scans waiting for a human; lives with the shared row, not a shelf. */
  scanReviews: ServerDataShape['scanReviews'];
  schemaVersion: number;
  updatedAt: string;
}

export interface StorePartitions {
  accounts: Record<string, AccountPartition>;
  buckets: Record<string, BucketPartition>;
  shared: SharedPartition;
}

export interface PartitionDiff {
  accountUpserts: AccountPartition[];
  accountDeletes: string[];
  bucketUpserts: BucketPartition[];
  bucketDeletes: string[];
  shared: SharedPartition | null;
}

export interface AccountGuardResult {
  partitions: StorePartitions;
  /** Accounts that would have vanished and were put back. */
  restored: string[];
  /** Buckets that were emptied and were kept at their fuller revision. */
  keptBuckets: string[];
}

const COLLECTIONS = ['books', 'sessions', 'verificationEvents', 'tbr', 'dailyAggregates', 'notes'] as const;

export function bucketRecordCount(bucket: UserCloudBucket | null | undefined): number {
  if (!bucket) return 0;
  let total = Object.keys(bucket.profile ? { profile: 1 } : {}).length;
  for (const key of COLLECTIONS) {
    const value = (bucket as unknown as Record<string, unknown>)[key];
    if (value && typeof value === 'object') total += Object.keys(value as object).length;
  }
  return total;
}

export function bucketIsEmpty(bucket: UserCloudBucket | null | undefined): boolean {
  return bucketRecordCount(bucket) === 0;
}

function isoOrNow(value: string | undefined | null): string {
  if (!value) return new Date().toISOString();
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? new Date(ms).toISOString() : new Date().toISOString();
}

/** Split the in-memory document into the three tables. */
export function splitStore(store: ServerDataShape): StorePartitions {
  const now = isoOrNow(store.updatedAt ?? new Date().toISOString());
  const accounts: Record<string, AccountPartition> = {};
  for (const [id, record] of Object.entries(store.accountsById ?? {})) {
    accounts[id] = accountToPartition(id, record, accountUpdatedAt(record, now));
  }

  const buckets: Record<string, BucketPartition> = {};
  for (const [userId, bucket] of Object.entries(store.usersData ?? {})) {
    buckets[userId] = {
      user_id: userId,
      payload: bucket,
      records: bucketRecordCount(bucket),
      updated_at: isoOrNow(bucket.updatedAt ?? now),
    };
  }

  return {
    accounts,
    buckets,
    shared: {
      passwordResets: store.passwordResets ?? {},
      liveWatchRooms: store.liveWatchRooms ?? {},
      challenges: store.challenges ?? {},
      duels: store.duels ?? {},
      followsByUserId: store.followsByUserId ?? {},
      sparksByEventId: store.sparksByEventId ?? {},
      activityFeed: store.activityFeed ?? [],
      scanReviews: store.scanReviews ?? {},
      schemaVersion: store.schemaVersion ?? 0,
      updatedAt: now,
    },
  };
}

/**
 * The row timestamp for an account.
 *
 * Deliberately derived from the account's own data rather than "now": a diff is
 * computed by comparing rows, so a timestamp that moves on every split would
 * make every read look like a write and rewrite every account row each time.
 */
export function accountUpdatedAt(record: StoredAccountRecord, fallback: string): string {
  return isoOrNow(
    record.emailVerifiedAt ??
      record.recoveryIssuedAt ??
      record.user?.last_verified_session_at ??
      record.user?.created_at ??
      fallback
  );
}

export function accountToPartition(id: string, record: StoredAccountRecord, updatedAt: string): AccountPartition {
  return {
    id,
    username: record.user?.username ?? '',
    email: record.user?.email ?? null,
    google_sub: record.googleSubject ?? null,
    created_at: isoOrNow(record.user?.created_at ?? updatedAt),
    profile: record.user,
    passwordSalt: record.passwordSalt ?? '',
    passwordHash: record.passwordHash ?? '',
    recoverySalt: record.recoverySalt ?? null,
    recoveryHash: record.recoveryHash ?? null,
    recoveryIssuedAt: record.recoveryIssuedAt ?? null,
    emailVerifiedAt: record.emailVerifiedAt ?? null,
    updated_at: updatedAt,
  };
}

export function partitionToAccount(partition: AccountPartition): StoredAccountRecord {
  return {
    user: partition.profile,
    passwordSalt: partition.passwordSalt,
    passwordHash: partition.passwordHash,
    googleSubject: partition.google_sub,
    recoverySalt: partition.recoverySalt,
    recoveryHash: partition.recoveryHash,
    recoveryIssuedAt: partition.recoveryIssuedAt,
    emailVerifiedAt: partition.emailVerifiedAt,
  };
}

/**
 * Rebuild the document from rows, with the lookup indexes derived from the
 * accounts themselves. An index can never be the only reason a reader cannot
 * sign in.
 */
export function joinStore(parts: StorePartitions, fallback?: Partial<ServerDataShape>): ServerDataShape {
  const accountsById: Record<string, StoredAccountRecord> = {};
  const accountIdByEmail: Record<string, string> = {};
  const accountIdByUsername: Record<string, string> = {};
  const accountIdByGoogleSub: Record<string, string> = {};

  for (const [id, partition] of Object.entries(parts.accounts ?? {})) {
    if (!partition || typeof partition !== 'object') continue;
    accountsById[id] = partitionToAccount(partition);
    const email = (partition.email ?? partition.profile?.email ?? '').trim().toLowerCase();
    if (email) accountIdByEmail[email] = id;
    const username = (partition.username ?? partition.profile?.username ?? '').trim().toLowerCase();
    if (username) accountIdByUsername[username] = id;
    if (partition.google_sub) accountIdByGoogleSub[partition.google_sub] = id;
  }

  const usersData: Record<string, UserCloudBucket> = {};
  for (const [userId, bucket] of Object.entries(parts.buckets ?? {})) {
    if (!bucket?.payload) continue;
    const account = accountsById[userId];
    usersData[userId] = {
      ...bucket.payload,
      // A bucket without a profile is a bug, not a reason to lose the shelf.
      profile: bucket.payload.profile ?? account?.user ?? fallback?.usersData?.[userId]?.profile,
    } as UserCloudBucket;
  }

  // Buckets whose account row is missing are kept, not dropped: losing the
  // account is recoverable, losing the reading sessions is not.
  for (const [userId, bucket] of Object.entries(fallback?.usersData ?? {})) {
    if (!usersData[userId]) usersData[userId] = bucket;
  }

  const shared = parts.shared;
  return {
    accountsById,
    accountIdByEmail,
    accountIdByUsername,
    accountIdByGoogleSub,
    passwordResets: shared?.passwordResets ?? {},
    usersData,
    liveWatchRooms: shared?.liveWatchRooms ?? {},
    challenges: shared?.challenges ?? {},
    duels: shared?.duels ?? {},
    followsByUserId: shared?.followsByUserId ?? {},
    sparksByEventId: shared?.sparksByEventId ?? {},
    activityFeed: shared?.activityFeed ?? [],
    scanReviews: shared?.scanReviews ?? {},
    schemaVersion: shared?.schemaVersion ?? fallback?.schemaVersion,
    updatedAt: shared?.updatedAt ?? fallback?.updatedAt ?? new Date().toISOString(),
  };
}

function stableStringify(value: unknown): string {
  return JSON.stringify(value ?? null);
}

/** A shelf without its row timestamp — content, not bookkeeping. */
function bucketContent(bucket: UserCloudBucket | null | undefined): string {
  if (!bucket) return 'null';
  const rest: Record<string, unknown> = { ...(bucket as unknown as Record<string, unknown>) };
  delete rest.updatedAt;
  return stableStringify(rest);
}

/** The shared row without its row timestamp — content, not bookkeeping. */
function sharedContent(shared: SharedPartition | undefined | null): string {
  if (!shared) return 'null';
  const { updatedAt, ...rest } = shared as SharedPartition & { updatedAt?: string };
  void updatedAt;
  return stableStringify(rest);
}

/**
 * Only what changed. Without this, "one row per reader" would still mean
 * rewriting every reader on every sync.
 */
export function diffPartitions(previous: StorePartitions | null, next: StorePartitions): PartitionDiff {
  const accountUpserts: AccountPartition[] = [];
  const bucketUpserts: BucketPartition[] = [];

  for (const [id, partition] of Object.entries(next.accounts)) {
    const before = previous?.accounts?.[id];
    if (!before || stableStringify(before) !== stableStringify(partition)) {
      accountUpserts.push(partition);
    }
  }

  for (const [userId, bucket] of Object.entries(next.buckets)) {
    const before = previous?.buckets?.[userId];
    // Compare the shelf, not its bookkeeping timestamp: a re-read is not a write.
    if (!before || bucketContent(before.payload) !== bucketContent(bucket.payload)) {
      bucketUpserts.push(bucket);
    }
  }

  const accountDeletes = Object.keys(previous?.accounts ?? {}).filter((id) => !next.accounts[id]);
  const bucketDeletes = Object.keys(previous?.buckets ?? {}).filter((id) => !next.buckets[id]);
  const shared = !previous || sharedContent(previous.shared) !== sharedContent(next.shared)
    ? { ...next.shared, updatedAt: new Date().toISOString() }
    : null;

  return { accountUpserts, accountDeletes, bucketUpserts, bucketDeletes, shared };
}

export function diffIsEmpty(diff: PartitionDiff): boolean {
  return (
    diff.accountUpserts.length === 0 &&
    diff.accountDeletes.length === 0 &&
    diff.bucketUpserts.length === 0 &&
    diff.bucketDeletes.length === 0 &&
    diff.shared === null
  );
}

export function diffSize(diff: PartitionDiff): number {
  return (
    diff.accountUpserts.length +
    diff.accountDeletes.length +
    diff.bucketUpserts.length +
    diff.bucketDeletes.length +
    (diff.shared ? 1 : 0)
  );
}

/**
 * The guard.
 *
 * A process that wakes up with an empty or partial view of the database must
 * never be allowed to delete readers: that is precisely how a free host's cold
 * start became "Booklit deleted my account". Deletions are only written when the
 * caller says so — account deletion, or a signup being rolled back — and an
 * emptied bucket is replaced by the fuller revision we already had.
 */
export function guardPartitions(
  next: StorePartitions,
  previous: StorePartitions | null,
  options: { allowAccountRemoval?: boolean; allowBucketEmpties?: string[] } = {}
): AccountGuardResult {
  const restored: string[] = [];
  const keptBuckets: string[] = [];
  const accounts = { ...next.accounts };
  const buckets = { ...next.buckets };

  if (previous) {
    if (!options.allowAccountRemoval) {
      for (const id of Object.keys(previous.accounts)) {
        if (!accounts[id]) {
          accounts[id] = previous.accounts[id];
          restored.push(id);
          // Put the shelf back too: an account without its data is a hollow login.
          if (previous.buckets[id] && !buckets[id]) buckets[id] = previous.buckets[id];
        }
      }
    }

    const allowed = new Set(options.allowBucketEmpties ?? []);
    for (const [userId, before] of Object.entries(previous.buckets)) {
      const after = buckets[userId];
      if (!after) {
        if (!options.allowAccountRemoval) {
          buckets[userId] = before;
          keptBuckets.push(userId);
        }
        continue;
      }
      if (allowed.has(userId)) continue;
      if (before.records > after.records) {
        buckets[userId] = before;
        keptBuckets.push(userId);
      }
    }
  }

  return {
    partitions: {
      accounts,
      buckets,
      shared: next.shared,
    },
    restored,
    keptBuckets,
  };
}

/**
 * Merge two views of the same shelf, record by record.
 *
 * Two devices can sync while an instance is being replaced; taking "the newer
 * bucket" wholesale would silently drop the sessions that only the other copy
 * knew about. Union the records, and let the newer revision win a tie.
 */
export function mergeBuckets(a: UserCloudBucket | undefined, b: UserCloudBucket | undefined): UserCloudBucket | undefined {
  if (!a) return b;
  if (!b) return a;
  const newer = isoOrNow(b.updatedAt) >= isoOrNow(a.updatedAt) ? b : a;
  const older = newer === b ? a : b;
  const merged: Record<string, unknown> = { ...(older as unknown as Record<string, unknown>) };

  for (const key of COLLECTIONS) {
    const left = ((older as unknown as Record<string, unknown>)[key] ?? {}) as Record<string, unknown>;
    const right = ((newer as unknown as Record<string, unknown>)[key] ?? {}) as Record<string, unknown>;
    const combined: Record<string, unknown> = { ...left };
    for (const [id, record] of Object.entries(right)) {
      const existing = combined[id];
      if (!existing) {
        combined[id] = record;
        continue;
      }
      const leftTime = isoOrNow((existing as { updated_at?: string })?.updated_at ?? null);
      const rightTime = isoOrNow((record as { updated_at?: string })?.updated_at ?? null);
      combined[id] = rightTime >= leftTime ? record : existing;
    }
    merged[key] = combined;
  }

  merged.updatedAt = newer.updatedAt ?? older.updatedAt;
  merged.profile = newer.profile ?? older.profile;
  return merged as unknown as UserCloudBucket;
}

/** Merge a local copy with the durable copy: union, never subtract. */
export function mergeStores(local: ServerDataShape, durable: ServerDataShape): ServerDataShape {
  const accountsById: Record<string, StoredAccountRecord> = { ...local.accountsById };
  for (const [id, record] of Object.entries(durable.accountsById ?? {})) {
    const existing = accountsById[id];
    if (!existing) {
      accountsById[id] = record;
      continue;
    }
    accountsById[id] = {
      ...existing,
      ...record,
      // A recovery code issued later is the one that works.
      recoveryHash: record.recoveryHash ?? existing.recoveryHash,
      recoverySalt: record.recoverySalt ?? existing.recoverySalt,
      recoveryIssuedAt: record.recoveryIssuedAt ?? existing.recoveryIssuedAt,
      emailVerifiedAt: record.emailVerifiedAt ?? existing.emailVerifiedAt,
      googleSubject: record.googleSubject ?? existing.googleSubject,
    };
  }

  const usersData: Record<string, UserCloudBucket> = { ...local.usersData };
  for (const [userId, bucket] of Object.entries(durable.usersData ?? {})) {
    usersData[userId] = mergeBuckets(usersData[userId], bucket) as UserCloudBucket;
  }

  const newer = isoOrNow(durable.updatedAt) >= isoOrNow(local.updatedAt) ? durable : local;

  return {
    accountsById,
    accountIdByEmail: { ...local.accountIdByEmail, ...durable.accountIdByEmail },
    accountIdByUsername: { ...local.accountIdByUsername, ...durable.accountIdByUsername },
    accountIdByGoogleSub: { ...local.accountIdByGoogleSub, ...durable.accountIdByGoogleSub },
    passwordResets: { ...local.passwordResets, ...durable.passwordResets },
    usersData,
    liveWatchRooms: { ...local.liveWatchRooms, ...durable.liveWatchRooms },
    challenges: { ...local.challenges, ...durable.challenges },
    duels: { ...local.duels, ...durable.duels },
    followsByUserId: {
      ...local.followsByUserId,
      ...durable.followsByUserId,
    },
    sparksByEventId: { ...local.sparksByEventId, ...durable.sparksByEventId },
    activityFeed: (newer.activityFeed ?? []).slice(0, 200),
    scanReviews: { ...local.scanReviews, ...durable.scanReviews },
    schemaVersion: durable.schemaVersion ?? local.schemaVersion,
    updatedAt: newer.updatedAt,
  };
}

export function emptyPartitions(): StorePartitions {
  return { accounts: {}, buckets: {}, shared: splitStore({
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
    scanReviews: {},
  }).shared };
}

export function partitionSummary(parts: StorePartitions): {
  accounts: number;
  buckets: number;
  records: number;
  feed: number;
} {
  const buckets = Object.values(parts.buckets);
  return {
    accounts: Object.keys(parts.accounts).length,
    buckets: buckets.length,
    records: buckets.reduce((total, bucket) => total + bucket.records, 0),
    feed: (parts.shared?.activityFeed ?? []).length,
  };
}
