import {
  ActivityFeedEvent,
  LiveWatchSession,
  ReadingChallenge,
  ReadingDuel,
  UserProfile,
} from '../types';
import fs from 'fs';
import {
  flushRemoteSave,
  isRemoteConfigured,
  queueRemoteSave,
  readLocalJson,
  readRemoteJson,
  resolveStorageLocation,
  storageDiagnostics,
  writeLocalJson,
} from './storage';

export interface StoredAccountRecord {
  user: UserProfile;
  /** Empty for Google-only accounts that never chose a password. */
  passwordSalt: string;
  passwordHash: string;
  /** Google "sub" claim — stable per Google account, used to match sign-ins. */
  googleSubject?: string | null;
  /**
   * Offline recovery: a one-time code the reader saves. Email links need a mail
   * provider; a recovery code always works, even on a server with no mail.
   */
  recoverySalt?: string | null;
  recoveryHash?: string | null;
  recoveryIssuedAt?: string | null;
  emailVerifiedAt?: string | null;
}

export interface PasswordResetRecord {
  accountId: string;
  email: string;
  requestedAt: string;
  expiresAt: string;
  usedAt?: string | null;
}

export interface UserCloudBucket {
  profile: UserProfile;
  books: Record<string, unknown>;
  sessions: Record<string, unknown>;
  verificationEvents: Record<string, unknown>;
  tbr: Record<string, unknown>;
  dailyAggregates: Record<string, unknown>;
  /** Sticky notes and page notes, keyed by id. Optional: older buckets lack it. */
  notes?: Record<string, unknown>;
  updatedAt: string;
}

export interface ServerDataShape {
  accountsById: Record<string, StoredAccountRecord>;
  accountIdByEmail: Record<string, string>;
  accountIdByUsername: Record<string, string>;
  /** Google subject → account id (Google sign-in lookup). */
  accountIdByGoogleSub: Record<string, string>;
  /** sha256(reset token) → pending reset. Tokens themselves are never stored. */
  passwordResets: Record<string, PasswordResetRecord>;
  usersData: Record<string, UserCloudBucket>;
  liveWatchRooms: Record<string, LiveWatchSession>;
  challenges: Record<string, ReadingChallenge>;
  duels: Record<string, ReadingDuel>;
  followsByUserId: Record<string, string[]>;
  /** Sparks (Booklit's verified "like") keyed by activity event id → user ids. */
  sparksByEventId: Record<string, string[]>;
  activityFeed: ActivityFeedEvent[];
  /** ISO timestamp of the last durable write (used to pick the freshest copy). */
  updatedAt?: string;
  schemaVersion?: number;
}

export const STORE_SCHEMA_VERSION = 5;

function createEmptyStore(): ServerDataShape {
  return {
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
    schemaVersion: STORE_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
  };
}

function normalizeStore(parsed: Partial<ServerDataShape> | null | undefined): ServerDataShape {
  const empty = createEmptyStore();
  if (!parsed || typeof parsed !== 'object') return empty;
  return {
    accountsById: parsed.accountsById ?? {},
    accountIdByEmail: parsed.accountIdByEmail ?? {},
    accountIdByUsername: parsed.accountIdByUsername ?? {},
    accountIdByGoogleSub: parsed.accountIdByGoogleSub ?? {},
    passwordResets: parsed.passwordResets ?? {},
    usersData: parsed.usersData ?? {},
    liveWatchRooms: parsed.liveWatchRooms ?? {},
    challenges: parsed.challenges ?? {},
    duels: parsed.duels ?? {},
    followsByUserId: parsed.followsByUserId ?? {},
    sparksByEventId: parsed.sparksByEventId ?? {},
    activityFeed: Array.isArray(parsed.activityFeed) ? parsed.activityFeed : [],
    schemaVersion: STORE_SCHEMA_VERSION,
    updatedAt: parsed.updatedAt ?? new Date().toISOString(),
  };
}

// ---- In-process cache -------------------------------------------------------
// Next.js compiles every API route into its own bundle, so each route can hold
// its own copy of this module while sharing the same data file. The cache is
// therefore validated against the file's mtime on every read; a newer file on
// disk always wins, which keeps concurrent routes from clobbering each other.
let cache: ServerDataShape | null = null;
let cacheFileMtimeMs = 0;
// `durableHydrated` = the document has been reconciled with the durable source
// (remote database / disk). A plain in-memory read must never satisfy it.
let durableHydrated = false;
let hydrationPromise: Promise<void> | null = null;
let lastSavedAt: string | null = null;
let lastSaveError: string | null = null;

function dataFileMtimeMs(): number {
  try {
    return fs.statSync(resolveStorageLocation().dataFile).mtimeMs;
  } catch {
    return 0;
  }
}

function updatedAtMs(store: ServerDataShape | null): number {
  if (!store?.updatedAt) return 0;
  const ms = new Date(store.updatedAt).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function accountCount(store: ServerDataShape | null): number {
  return store ? Object.keys(store.accountsById ?? {}).length : 0;
}

/**
 * Load the durable document once per process. API routes await this before
 * touching the store so a fresh instance (right after a deploy) restores every
 * account, tether, spark, duel and cloud snapshot instead of starting empty.
 */
export async function ensureStoreHydrated(): Promise<void> {
  if (durableHydrated) return;
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      const local = normalizeStore(readLocalJson() as Partial<ServerDataShape> | null);
      let chosen = local;

      if (isRemoteConfigured()) {
        const remote = normalizeStore((await readRemoteJson()) as Partial<ServerDataShape> | null);
        const remoteHasData = accountCount(remote) > 0;
        const localHasData = accountCount(local) > 0;

        if (remoteHasData && (!localHasData || updatedAtMs(remote) >= updatedAtMs(local))) {
          chosen = remote;
        } else if (remoteHasData && accountCount(remote) >= accountCount(local)) {
          chosen = remote;
        } else if (localHasData && !remoteHasData) {
          // Local copy is richer (e.g. first boot with a blank database): push it up.
          queueRemoteSave(local);
        }
      }

      // One hygiene pass per boot: trim sparks whose events have rotated out of
      // the feed and tethers pointing at deleted accounts. Cheap here, and it
      // keeps the single document from bloating over months of use.
      const compacted = compactServerStore(chosen);
      if (compacted.changed) {
        chosen.updatedAt = new Date().toISOString();
        queueRemoteSave(chosen);
      }

      cache = chosen;
      durableHydrated = true;
      // Seed the local working copy from the durable copy when needed.
      if (accountCount(chosen) > 0 && writeLocalJson(chosen)) {
        cacheFileMtimeMs = dataFileMtimeMs();
      }
    })().finally(() => {
      hydrationPromise = null;
    });
  }
  await hydrationPromise;
}

export function readServerStore(): ServerDataShape {
  const location = resolveStorageLocation();

  // Read-only host: memory is the only place we can hold the document.
  if (cache && !location.writable) return cache;

  const mtime = dataFileMtimeMs();
  if (cache && mtime > 0 && mtime === cacheFileMtimeMs) return cache;

  // Another route (or instance) wrote a newer document, or this process has not
  // loaded anything yet — read the freshest copy from disk.
  const fromDisk = normalizeStore(readLocalJson() as Partial<ServerDataShape> | null);

  // A missing file is ambiguous (first boot, or a remote-backed instance whose
  // local write failed). Never trade known accounts for an unknown disk state.
  if (mtime === 0 && cache && accountCount(cache) > 0) return cache;

  cache = fromDisk;
  cacheFileMtimeMs = mtime;
  return cache;
}

export function writeServerStore(data: ServerDataShape): boolean {
  data.schemaVersion = STORE_SCHEMA_VERSION;
  data.updatedAt = new Date().toISOString();
  cache = data;

  const localOk = writeLocalJson(data);
  queueRemoteSave(data);

  if (localOk) {
    cacheFileMtimeMs = dataFileMtimeMs();
    lastSavedAt = data.updatedAt;
    lastSaveError = null;
  } else {
    lastSaveError = 'Local data directory is not writable.';
  }
  return localOk || isRemoteConfigured();
}

/** Await the durable write — used on signup/login-critical mutations. */
export async function persistStoreNow(data: ServerDataShape): Promise<boolean> {
  const accepted = writeServerStore(data);
  if (!isRemoteConfigured()) return accepted;
  const remoteOk = await flushRemoteSave();
  return remoteOk;
}

export function getStoreDiagnostics(): Record<string, unknown> {
  const store = readServerStore();
  return storageDiagnostics({
    accounts: Object.keys(store.accountsById ?? {}).length,
    tethers: Object.values(store.followsByUserId ?? {}).reduce(
      (acc, list) => acc + (Array.isArray(list) ? list.length : 0),
      0
    ),
    sparks: Object.values(store.sparksByEventId ?? {}).reduce(
      (acc, list) => acc + (Array.isArray(list) ? list.length : 0),
      0
    ),
    duels: Object.keys(store.duels ?? {}).length,
    challenges: Object.keys(store.challenges ?? {}).length,
    activityEvents: (store.activityFeed ?? []).length,
    lastUpdatedAt: store.updatedAt ?? null,
    lastSavedAt:
      lastSavedAt ??
      (dataFileMtimeMs() > 0 ? new Date(dataFileMtimeMs()).toISOString() : null),
    lastSaveError,
    durableHydrated,
    dataFile: resolveStorageLocation().dataFile,
  });
}

/**
 * Storage hygiene for a single-document store.
 *
 * The document is rewritten in full on every mutation, so anything that grows
 * without a bound eventually costs every reader. Sparks are the one structure
 * that outlived its event: an event rotates out of the 120-item feed while its
 * spark list stays behind forever. This trims what can no longer be seen,
 * drops tethers to accounts that no longer exist, and reports what changed so
 * the caller can persist once instead of on every request.
 */
export function compactServerStore(store: ServerDataShape): { changed: boolean; droppedSparks: number; droppedTethers: number } {
  const before = JSON.stringify(store).length;

  const liveEvents = new Set((store.activityFeed ?? []).map((event) => event.id));
  let droppedSparks = 0;
  for (const eventId of Object.keys(store.sparksByEventId ?? {})) {
    if (!liveEvents.has(eventId)) {
      droppedSparks += (store.sparksByEventId[eventId] ?? []).length;
      delete store.sparksByEventId[eventId];
      continue;
    }
    const list = store.sparksByEventId[eventId];
    if (list.length > 300) {
      droppedSparks += list.length - 300;
      store.sparksByEventId[eventId] = list.slice(0, 300);
    }
  }

  const knownAccounts = new Set(Object.keys(store.accountsById ?? {}));
  let droppedTethers = 0;
  for (const [userId, list] of Object.entries(store.followsByUserId ?? {})) {
    if (!knownAccounts.has(userId)) {
      droppedTethers += list.length;
      delete store.followsByUserId[userId];
      continue;
    }
    const cleaned = Array.from(new Set(list.filter((id) => knownAccounts.has(id))));
    if (cleaned.length !== list.length) {
      droppedTethers += list.length - cleaned.length;
      store.followsByUserId[userId] = cleaned;
    }
  }

  const cutoff = Date.now() - 45 * 86_400_000;
  const keptFeed = (store.activityFeed ?? []).filter(
    (event) => new Date(event.createdAt).getTime() >= cutoff
  );
  if (keptFeed.length !== (store.activityFeed ?? []).length) {
    store.activityFeed = keptFeed;
  }

  const changed = JSON.stringify(store).length !== before;
  return { changed, droppedSparks, droppedTethers };
}

export function appendActivityEvent(
  store: ServerDataShape,
  params: Omit<ActivityFeedEvent, 'id' | 'createdAt'>
): void {
  const entry: ActivityFeedEvent = {
    id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...params,
  };
  store.activityFeed = [entry, ...store.activityFeed].slice(0, 120);
}

const voiceRateBuckets = new Map<string, number[]>();

export function checkVoiceRateLimit(key: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const maxRequests = 12;

  const history = (voiceRateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (history.length >= maxRequests) {
    const oldest = history[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    voiceRateBuckets.set(key, history);
    return { allowed: false, retryAfterSeconds };
  }

  history.push(now);
  voiceRateBuckets.set(key, history);
  return { allowed: true, retryAfterSeconds: 0 };
}

// ---- Auth attempt throttling (brute-force protection) -----------------------
const authAttemptBuckets = new Map<string, number[]>();

export function checkAuthAttemptLimit(identifier: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxAttempts = 10;
  const key = identifier.trim().toLowerCase();

  const history = (authAttemptBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (history.length >= maxAttempts) {
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - history[0]) / 1000));
    authAttemptBuckets.set(key, history);
    return { allowed: false, retryAfterSeconds };
  }
  history.push(now);
  authAttemptBuckets.set(key, history);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function clearAuthAttemptLimit(identifier: string): void {
  authAttemptBuckets.delete(identifier.trim().toLowerCase());
}

// ---- Password reset throttling ---------------------------------------------
const passwordResetBuckets = new Map<string, number[]>();

/** At most 5 reset emails per address per 15 minutes. */
export function checkPasswordResetRateLimit(key: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxRequests = 5;
  const bucketKey = key.trim().toLowerCase();

  const history = (passwordResetBuckets.get(bucketKey) ?? []).filter((ts) => now - ts < windowMs);
  if (history.length >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - history[0]) / 1000));
    passwordResetBuckets.set(bucketKey, history);
    return { allowed: false, retryAfterSeconds };
  }
  history.push(now);
  passwordResetBuckets.set(bucketKey, history);
  return { allowed: true, retryAfterSeconds: 0 };
}
