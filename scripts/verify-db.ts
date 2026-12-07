import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newDb } from 'pg-mem';

// A throwaway working copy, exactly as a container would have.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'booklit-db-'));
process.env.BOOKLIT_DATA_DIR = dataDir;

/**
 * Database invariants.
 *
 * The v1.3 incident: readers' accounts vanished, because everything lived in one
 * JSON document that a cold, empty process could overwrite. These tests exercise
 * the replacement — row-per-reader storage, diffed writes, and the guard that
 * refuses to delete a reader — against a real Postgres engine (pg-mem), not a
 * mock.
 */

let passed = 0;
function check(name: string, fn: () => void | Promise<void>) {
  const result = fn();
  return Promise.resolve(result).then(() => {
    passed += 1;
    void name;
  });
}

function makeStore(
  overrides: Record<string, unknown> = {},
  now = '2026-02-01T09:00:00.000Z'
) {
  const store = {
    accountsById: {
      usr_1: {
        user: {
          id: 'usr_1',
          username: 'meron',
          email: 'meron@example.com',
          display_name: 'Meron T',
          created_at: '2026-01-02T00:00:00.000Z',
        },
        passwordSalt: 'salt-1',
        passwordHash: 'hash-1',
      },
      usr_2: {
        user: {
          id: 'usr_2',
          username: 'dawit',
          email: 'dawit@example.com',
          display_name: 'Dawit A',
          created_at: '2026-01-03T00:00:00.000Z',
        },
        passwordSalt: 'salt-2',
        passwordHash: 'hash-2',
        googleSubject: 'google-2',
      },
    },
    accountIdByEmail: { 'meron@example.com': 'usr_1', 'dawit@example.com': 'usr_2' },
    accountIdByUsername: { meron: 'usr_1', dawit: 'usr_2' },
    accountIdByGoogleSub: { 'google-2': 'usr_2' },
    passwordResets: {},
    usersData: {
      usr_1: {
        profile: { id: 'usr_1', username: 'meron' },
        books: { 'book-1': { id: 'book-1', title: 'Dune', updated_at: now } },
        sessions: { 'sess-1': { id: 'sess-1', actual_minutes: 30, updated_at: now } },
        verificationEvents: {},
        tbr: {},
        dailyAggregates: {},
        notes: { 'note-1': { id: 'note-1', body: 'keep going', updated_at: now } },
        updatedAt: now,
      },
      usr_2: {
        profile: { id: 'usr_2', username: 'dawit' },
        books: { 'book-2': { id: 'book-2', title: 'Fikir Eske Mekabir', updated_at: now } },
        sessions: {},
        verificationEvents: {},
        tbr: {},
        dailyAggregates: {},
        notes: {},
        updatedAt: now,
      },
    },
    liveWatchRooms: {},
    challenges: {},
    duels: {},
    followsByUserId: { usr_1: ['usr_2'] },
    sparksByEventId: {},
    activityFeed: [
      { id: 'act_1', actorUserId: 'usr_1', createdAt: now, type: 'session', summary: 'read 30m' },
    ],
    schemaVersion: 5,
    updatedAt: now,
    ...overrides,
  };
  return store as unknown as import('../src/lib/server/store').ServerDataShape;
}

async function run() {
  const partitions = await import('../src/lib/server/partitions');
  const db = await import('../src/lib/server/db');

  // ---- 1. Split / join -----------------------------------------------------

  await check('split', () => {
    const parts = partitions.splitStore(makeStore());
    assert.equal(Object.keys(parts.accounts).length, 2, 'one row per account');
    assert.equal(Object.keys(parts.buckets).length, 2, 'one row per reader');
    assert.equal(parts.buckets.usr_1.records >= 4, true, 'records are counted for the guard');
    assert.equal(parts.shared.activityFeed.length, 1, 'the feed lives in the shared row');
  });

  await check('join rebuilds indexes from accounts', () => {
    const parts = partitions.splitStore(makeStore({ accountIdByEmail: {}, accountIdByUsername: {} }));
    const joined = partitions.joinStore(parts);
    assert.equal(joined.accountIdByEmail['meron@example.com'], 'usr_1');
    assert.equal(joined.accountIdByUsername['dawit'], 'usr_2');
    assert.equal(joined.accountIdByGoogleSub['google-2'], 'usr_2');
    assert.equal((joined.usersData.usr_1.books['book-1'] as { title: string }).title, 'Dune');
  });

  await check('join keeps a bucket whose account row is missing', () => {
    const parts = partitions.splitStore(makeStore());
    delete parts.accounts.usr_2;
    const joined = partitions.joinStore(parts);
    assert.ok(joined.usersData.usr_2, 'a shelf is never dropped because its account row is gone');
  });

  // ---- 2. Diffs ------------------------------------------------------------

  await check('diff touches only the changed reader', () => {
    const before = partitions.splitStore(makeStore());
    const nextStore = makeStore();
    nextStore.usersData.usr_1.books['book-9'] = { id: 'book-9', title: 'New' };
    const after = partitions.splitStore(nextStore);
    const diff = partitions.diffPartitions(before, after);
    assert.equal(diff.bucketUpserts.length, 1, 'one shelf written, not the whole database');
    assert.equal(diff.bucketUpserts[0].user_id, 'usr_1');
    assert.equal(diff.accountUpserts.length, 0, 'accounts unchanged');
    assert.equal(partitions.diffIsEmpty(diff), false);
  });

  await check('review queue and transcripts survive split, join and diff', () => {
    // A partial scan waits in a queue and keeps the words it saw, so a challenge
    // can be asked of it later. Neither may be lost when the store round-trips.
    const store = makeStore();
    (store as unknown as { scanReviews: Record<string, unknown> }).scanReviews = {
      'rev-usr_1-book-1-12': {
        id: 'rev-usr_1-book-1-12',
        user_id: 'usr_1',
        book_id: 'book-1',
        expected_page: 12,
        observed_page: 12,
        verdict: 'partial',
        reasons: ['Only part of the page was legible'],
        created_at: '2026-02-01T09:10:00.000Z',
        status: 'pending',
      },
    };
    (store.usersData.usr_1 as unknown as { scanIndex: unknown }).scanIndex = {
      'book-1': {
        12: { text: 'the harbour was still that morning', confidence: 0.8, at: '2026-02-01T09:10:00.000Z' },
      },
    };

    const parts = partitions.splitStore(store);
    assert.equal(Object.keys(parts.shared.scanReviews).length, 1, 'the queue lives in the shared row');
    const joined = partitions.joinStore(parts);
    assert.equal(Object.keys(joined.scanReviews).length, 1, 'joined back');
    const transcripts = (joined.usersData.usr_1 as unknown as {
      scanIndex: Record<string, Record<string, { text: string }>>;
    }).scanIndex;
    assert.match(transcripts['book-1']['12'].text, /harbour/, 'the words the reader saw are kept');
  });

  await check('a store without a queue still normalises to an empty one', () => {
    const parts = partitions.splitStore(makeStore());
    const joined = partitions.joinStore(parts);
    assert.deepEqual(joined.scanReviews, {}, 'absent means empty, never undefined');
  });

  await check('an unchanged store produces no writes', () => {
    const before = partitions.splitStore(makeStore());
    const after = partitions.splitStore(makeStore());
    assert.equal(partitions.diffIsEmpty(partitions.diffPartitions(before, after)), true);
  });

  // ---- 3. The guard --------------------------------------------------------

  await check('a cold, empty process cannot delete accounts', () => {
    const previous = partitions.splitStore(makeStore());
    const empty = partitions.splitStore(makeStore({ accountsById: {}, usersData: {} }));
    const guarded = partitions.guardPartitions(empty, previous);
    assert.equal(Object.keys(guarded.partitions.accounts).length, 2, 'accounts restored');
    assert.equal(Object.keys(guarded.partitions.buckets).length, 2, 'shelves restored');
    assert.deepEqual(guarded.restored.sort(), ['usr_1', 'usr_2']);
  });

  await check('an emptied bucket is replaced by the fuller revision', () => {
    const previous = partitions.splitStore(makeStore());
    const nextStore = makeStore();
    nextStore.usersData.usr_1.books = {};
    nextStore.usersData.usr_1.sessions = {};
    nextStore.usersData.usr_1.notes = {};
    const guarded = partitions.guardPartitions(partitions.splitStore(nextStore), previous);
    assert.equal(guarded.keptBuckets.includes('usr_1'), true);
    assert.ok(guarded.partitions.buckets.usr_1.payload.books['book-1'], 'the books survived');
  });

  await check('deliberate deletion is allowed', () => {
    const previous = partitions.splitStore(makeStore());
    const nextStore = makeStore();
    delete nextStore.accountsById.usr_2;
    delete nextStore.usersData.usr_2;
    const guarded = partitions.guardPartitions(partitions.splitStore(nextStore), previous, {
      allowAccountRemoval: true,
    });
    assert.equal(Object.keys(guarded.partitions.accounts).length, 1);
    assert.equal(guarded.restored.length, 0);
  });

  // ---- 4. Merges never subtract -------------------------------------------

  await check('mergeBuckets unions sessions from both copies', () => {
    const now = new Date().toISOString();
    const older = {
      profile: { id: 'u' },
      books: {},
      sessions: { s1: { id: 's1' } },
      verificationEvents: {},
      tbr: {},
      dailyAggregates: {},
      notes: {},
      updatedAt: '2026-02-01T00:00:00.000Z',
    } as never;
    const newer = {
      profile: { id: 'u' },
      books: {},
      sessions: { s2: { id: 's2' } },
      verificationEvents: {},
      tbr: {},
      dailyAggregates: {},
      notes: {},
      updatedAt: now,
    } as never;
    const merged = partitions.mergeBuckets(older, newer)!;
    assert.ok(merged.sessions.s1, 'the older copy’s session survived');
    assert.ok(merged.sessions.s2, 'the newer copy’s session survived');
  });

  await check('mergeStores keeps every account from both sides', () => {
    const local = makeStore();
    const durable = makeStore();
    delete local.accountsById.usr_2;
    delete local.usersData.usr_2;
    const merged = partitions.mergeStores(local, durable);
    assert.ok(merged.accountsById.usr_1);
    assert.ok(merged.accountsById.usr_2, 'the database’s account is not lost');
    assert.ok(merged.usersData.usr_2);
  });

  // ---- 5. Real Postgres (pg-mem) ------------------------------------------

  const memory = newDb();
  const adapter = memory.adapters.createPg();
  const pool = new adapter.Pool();
  const provider = new db.PostgresProvider(pool as never, pool as never, 'pg-mem');

  await check('schema is created on first read', async () => {
    const parts = await provider.read();
    assert.equal(Object.keys(parts.accounts).length, 0);
    const tables = await pool.query(
      `select table_name from information_schema.tables where table_schema = 'public'`
    );
    const names = tables.rows.map((row: { table_name: string }) => row.table_name);
    for (const name of ['booklit_accounts', 'booklit_user_data', 'booklit_shared']) {
      assert.ok(names.includes(name), `${name} must exist`);
    }
  });

  await check('a document becomes rows and comes back identical', async () => {
    const store = makeStore();
    const parts = partitions.splitStore(store);
    await provider.apply({
      accountUpserts: Object.values(parts.accounts),
      accountDeletes: [],
      bucketUpserts: Object.values(parts.buckets),
      bucketDeletes: [],
      shared: parts.shared,
    });

    const readBack = partitions.joinStore(await provider.read());
    assert.equal(Object.keys(readBack.accountsById).length, 2);
    assert.equal(readBack.accountsById.usr_2.googleSubject, 'google-2');
    assert.equal((readBack.usersData.usr_1.books['book-1'] as { title: string }).title, 'Dune');
    assert.equal(readBack.accountIdByEmail['dawit@example.com'], 'usr_2', 'indexes rebuilt');
    assert.equal(readBack.followsByUserId.usr_1[0], 'usr_2');
  });

  await check('writing one reader leaves the other rows untouched', async () => {
    const before = await pool.query(`select user_id, updated_at from booklit_user_data order by user_id`);
    const parts = partitions.splitStore(makeStore());
    const bucket = parts.buckets.usr_2;
    await provider.apply({
      accountUpserts: [],
      accountDeletes: [],
      bucketUpserts: [{ ...bucket, updated_at: '2030-01-01T00:00:00.000Z' }],
      bucketDeletes: [],
      shared: null,
    });
    const after = await pool.query(`select user_id, updated_at from booklit_user_data order by user_id`);
    const usr1Before = before.rows.find((row: { user_id: string }) => row.user_id === 'usr_1');
    const usr1After = after.rows.find((row: { user_id: string }) => row.user_id === 'usr_1');
    assert.equal(usr1Before.updated_at, usr1After.updated_at, 'the other reader was not rewritten');
  });

  await check('a stale copy cannot overwrite a newer shelf', async () => {
    const fresh = partitions.splitStore(makeStore());
    const bucket = { ...fresh.buckets.usr_1, updated_at: '2031-01-01T00:00:00.000Z' };
    await provider.apply({
      accountUpserts: [],
      accountDeletes: [],
      bucketUpserts: [
        { ...bucket, records: 99, payload: { ...bucket.payload, marker: 'newest' } as never },
      ],
      bucketDeletes: [],
      shared: null,
    });
    await provider.apply({
      accountUpserts: [],
      accountDeletes: [],
      bucketUpserts: [
        {
          ...bucket,
          updated_at: '2020-01-01T00:00:00.000Z',
          records: 1,
          payload: { ...bucket.payload, marker: 'stale' } as never,
        },
      ],
      bucketDeletes: [],
      shared: null,
    });
    const rows = await pool.query(`select payload from booklit_user_data where user_id = 'usr_1'`);
    assert.equal(rows.rows[0].payload.marker, 'newest', 'the newer shelf survived a stale write');
  });

  await check('deleting an account removes exactly one row', async () => {
    await provider.apply({
      accountUpserts: [],
      accountDeletes: ['usr_2'],
      bucketUpserts: [],
      bucketDeletes: ['usr_2'],
      shared: null,
    });
    const left = await pool.query(`select id from booklit_accounts order by id`);
    assert.deepEqual(
      left.rows.map((row: { id: string }) => row.id),
      ['usr_1']
    );
  });

  await check('a legacy document is imported once and archived', async () => {
    const legacyDb = newDb();
    const legacyAdapter = legacyDb.adapters.createPg();
    const legacyPool = new legacyAdapter.Pool();
    await legacyPool.query(
      `create table booklit_store (id text primary key, payload jsonb not null, updated_at text)`
    );
    await legacyPool.query(`insert into booklit_store (id, payload, updated_at) values ($1, $2::jsonb, $3)`, [
      'primary',
      JSON.stringify(makeStore()),
      new Date().toISOString(),
    ]);

    const legacyProvider = new db.PostgresProvider(legacyPool as never, legacyPool as never, 'pg-mem-legacy');
    const imported = await legacyProvider.read();
    assert.equal(Object.keys(imported.accounts).length, 2, 'legacy accounts became rows');
    assert.equal(Object.keys(imported.buckets).length, 2);

    const archived = await legacyPool.query(`select count(*)::int as count from booklit_store_archive`);
    assert.equal(archived.rows[0].count, 1, 'the original document is kept');
    const legacyRow = await legacyPool.query(`select count(*)::int as count from booklit_store`);
    assert.equal(legacyRow.rows[0].count, 1, 'the legacy row is never deleted');

    const second = await legacyProvider.read();
    assert.equal(Object.keys(second.accounts).length, 2, 'a second read is idempotent');
  });

  // ---- 6. The write path ---------------------------------------------------

  const durable = await import('../src/lib/server/durable');
  const storeModule = await import('../src/lib/server/store');

  await check('a queued write that loses an account is refused', async () => {
    await durable.closeDurable();
    db.setDurableProviderForTests(provider);
    // The provider already holds usr_1 only (usr_2 was deleted above).
    const start = await durable.readDurable();
    assert.equal(start.ok, true);
    durable.rememberDurableBaseline(start.partitions!);

    // A cold process that only knows about a new reader.
    const coldStore = makeStore();
    delete coldStore.accountsById.usr_1;
    delete coldStore.usersData.usr_1;
    coldStore.accountsById.usr_3 = {
      user: { id: 'usr_3', username: 'hana', email: 'hana@example.com' },
      passwordSalt: 's',
      passwordHash: 'h',
    } as never;
    coldStore.usersData.usr_3 = {
      profile: { id: 'usr_3' },
      books: {},
      sessions: {},
      verificationEvents: {},
      tbr: {},
      dailyAggregates: {},
      updatedAt: new Date().toISOString(),
    } as never;

    durable.queueDurableWrite(coldStore);
    const flushed = await durable.flushDurable();
    assert.equal(flushed.ok, true, flushed.error ?? '');

    const after = await provider.read();
    assert.ok(after.accounts.usr_1, 'the existing reader survived an empty-view write');
    assert.ok(after.accounts.usr_3, 'the new reader was written');
    assert.ok(durable.durableDiagnostics().restoredAccounts >= 1, 'the guard reports what it saved');
  });

  await check('an unreachable database blocks writes instead of emptying it', async () => {
    await durable.closeDurable();
    let reads = 0;
    const brokenProvider = {
      layout: 'postgres' as const,
      describe: 'broken:test',
      read: async () => {
        reads += 1;
        throw new Error('connection refused');
      },
      apply: async () => {
        throw new Error('should never write after a failed read');
      },
      close: async () => undefined,
    };
    db.setDurableProviderForTests(brokenProvider);
    const result = await durable.readDurable();
    assert.equal(result.ok, false);
    assert.ok(reads >= 2, 'reads are retried');
    const flush = await durable.flushDurable();
    assert.equal(flush.ok, false, 'a blind process must not write');
    assert.match(String(flush.error), /unreachable|refused/i);
    const diagnostics = durable.durableDiagnostics();
    assert.equal(diagnostics.blocked, true);
  });

  await check('store diagnostics expose the risk instead of hiding it', () => {
    const diagnostics = storeModule.getStoreDiagnostics();
    assert.ok('durable' in diagnostics, 'durability is reported');
    assert.ok(typeof diagnostics.accounts === 'number', 'account count is reported');
  });

  // ---- 7. Cold starts at the store level ---------------------------------

  const freshMemory = newDb();
  const freshAdapter = freshMemory.adapters.createPg();
  const freshPool = new freshAdapter.Pool();
  const freshProvider = new db.PostgresProvider(freshPool as never, freshPool as never, 'pg-mem-fresh');

  await durable.closeDurable();
  db.setDurableProviderForTests(freshProvider);
  storeModule.resetStoreForTests();

  await check('a restart with an empty container keeps every account', async () => {
    await storeModule.ensureStoreHydrated();
    const store = storeModule.readServerStore();

    // 200 readers sign up on the first instance.
    for (let i = 0; i < 200; i += 1) {
      const id = `usr_${i}`;
      store.accountsById[id] = {
        user: {
          id,
          username: `reader_${i}`,
          email: `reader${i}@example.com`,
          display_name: `Reader ${i}`,
          auth_provider: 'email_password',
          timezone: 'UTC',
          created_at: '2026-01-01T00:00:00.000Z',
          reading_goal_type: 'minutes_day',
          reading_goal_target: 30,
          preferred_genres: [],
          strike_count: 0,
          streak_count: 0,
          last_verified_session_at: null,
          settings_json: {} as never,
        },
        passwordSalt: 'salt',
        passwordHash: `hash-${i}`,
      };
      store.accountIdByEmail[`reader${i}@example.com`] = id;
      store.accountIdByUsername[`reader_${i}`] = id;
      store.usersData[id] = {
        profile: store.accountsById[id].user,
        books: { [`book-${i}`]: { id: `book-${i}`, title: `Book ${i}`, updated_at: '2026-01-01T00:00:00.000Z' } },
        sessions: { [`sess-${i}`]: { id: `sess-${i}`, actual_minutes: 30, updated_at: '2026-01-01T00:00:00.000Z' } },
        verificationEvents: {},
        tbr: {},
        dailyAggregates: {},
        notes: {},
        updatedAt: new Date().toISOString(),
      };
    }

    const persisted = await storeModule.persistStoreNow(store);
    assert.equal(persisted, true, '200 accounts must reach the database');

    // The container is recycled: disk gone, memory gone.
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.mkdirSync(dataDir, { recursive: true });
    storeModule.resetStoreForTests();
    await durable.closeDurable();
    db.setDurableProviderForTests(freshProvider);

    await storeModule.ensureStoreHydrated();
    const revived = storeModule.readServerStore();
    assert.equal(Object.keys(revived.accountsById).length, 200, 'every account came back');
    assert.equal(Object.keys(revived.usersData).length, 200, 'every shelf came back');
    assert.equal(revived.accountIdByEmail['reader199@example.com'], 'usr_199', 'sign-in works again');
    assert.equal(
      (revived.usersData.usr_150.sessions['sess-150'] as { actual_minutes: number }).actual_minutes,
      30
    );
  });

  await check('a reader syncing cannot touch another reader’s rows', async () => {
    const store = storeModule.readServerStore();
    const before = await freshPool.query(`select user_id, updated_at from booklit_user_data where user_id = 'usr_7'`);
    store.usersData.usr_3.books['book-new'] = { id: 'book-new', title: 'New' };
    await storeModule.persistStoreNow(store);
    const after = await freshPool.query(`select user_id, updated_at from booklit_user_data where user_id = 'usr_7'`);
    assert.equal(before.rows[0].updated_at, after.rows[0].updated_at, 'usr_7 was never rewritten');
  });

  await check('an unreachable database never accepts a write', async () => {
    await durable.closeDurable();
    db.setDurableProviderForTests({
      layout: 'postgres',
      describe: 'broken:store',
      read: async () => {
        throw new Error('connect ECONNREFUSED');
      },
      apply: async () => {
        throw new Error('must not write');
      },
      close: async () => undefined,
    });
    storeModule.resetStoreForTests();
    await storeModule.ensureStoreHydrated();
    const store = storeModule.readServerStore();
    store.accountsById.usr_new = {
      user: { id: 'usr_new', username: 'newbie', email: 'new@example.com' },
      passwordSalt: 's',
      passwordHash: 'h',
    } as never;
    const accepted = await storeModule.persistStoreNow(store);
    assert.equal(accepted, false, 'signup must fail loudly, not pretend');
    const diagnostics = storeModule.getStoreDiagnostics();
    const detail = diagnostics.durableDetail as {
      blocked: boolean;
      configured: boolean;
      blockReason: string | null;
    };
    assert.equal(detail.blocked, true, 'the process is marked blind');
    assert.equal(detail.configured, true, 'a database is configured, just unreachable');
    assert.ok(String(detail.blockReason).length > 0, 'the reason is reported');
  });

  // ---- 8. A pasted connection string is read the way a human meant it ------

  await check('a markdown-mangled connection string is repaired, not obeyed blindly', () => {
    const mangled =
      'postgresql://postgres.grjwqnapmdexqrckmjfa:Hunter22@[aws-1-eu-west-1.pooler.supabase.com:5432/postgres](http://aws-1-eu-west-1.pooler.supabase.com:5432/postgres)';
    const clean = db.sanitizeConnectionString(mangled);
    assert.equal(
      clean,
      'postgresql://postgres.grjwqnapmdexqrckmjfa:Hunter22@aws-1-eu-west-1.pooler.supabase.com:5432/postgres',
      'brackets and the repeated link are removed'
    );
    const shape = db.inspectConnection(clean);
    assert.equal(shape.pooled, true);
    assert.equal(shape.userHasProjectRef, true, 'the project reference survives');
    assert.equal(shape.host, 'aws-1-eu-west-1.pooler.supabase.com:5432');
  });

  await check('a password pasted inside placeholder brackets is unwrapped', () => {
    const pasted =
      'postgresql://postgres.grjwqnapmdexqrckmjfa:[example123]@[aws-1-eu-west-1.pooler.supabase.com:5432/postgres](http://aws-1-eu-west-1.pooler.supabase.com:5432/postgres)';
    assert.equal(
      db.sanitizeConnectionString(pasted),
      'postgresql://postgres.grjwqnapmdexqrckmjfa:example123@aws-1-eu-west-1.pooler.supabase.com:5432/postgres',
      'brackets removed from the password and the host'
    );
  });

  await check('the reported database name is one tidy host, never the pasted mess', () => {
    const mangled =
      'postgresql://postgres.grjwqnapmdexqrckmjfa:example123@[aws-1-eu-west-1.pooler.supabase.com:5432/postgres](http://aws-1-eu-west-1.pooler.supabase.com:5432/postgres)';
    assert.equal(db.describeConnection(mangled), 'postgres:aws-1-eu-west-1.pooler.supabase.com:5432');
    assert.doesNotMatch(db.describeConnection(mangled), /[\[\]()]|http/);
  });

  await check('an IPv6 literal host is not “repaired” away', () => {
    const literal = 'postgresql://postgres:pw@[2a05:d018:b3f:4d00::1]:5432/postgres';
    assert.equal(db.sanitizeConnectionString(literal), literal);
  });

  await check('the pooler user-name rule is named when auth fails', () => {
    const message = 'password authentication failed for user "postgres"';
    const poolerNoRef = 'postgresql://postgres:Hunter22@aws-1-eu-west-1.pooler.supabase.com:5432/postgres';
    assert.match(String(db.diagnoseConnection(message, poolerNoRef)), /postgres\.<project-ref>/);
    const direct = 'postgresql://postgres:Hunter22@db.abcdefghijkl.supabase.co:5432/postgres';
    assert.doesNotMatch(String(db.diagnoseConnection(message, direct)), /project-ref/, 'direct host legitimately uses plain postgres');
  });

  await check('an unfilled password placeholder is reported as itself', () => {
    const withPlaceholder =
      'postgresql://postgres.grjwqnapmdexqrckmjfa:[YOUR-DATABASE-PASSWORD]@aws-1-eu-west-1.pooler.supabase.com:5432/postgres';
    const cleaned = db.sanitizeConnectionString(withPlaceholder);
    assert.equal(
      cleaned,
      'postgresql://postgres.grjwqnapmdexqrckmjfa:YOUR-DATABASE-PASSWORD@aws-1-eu-west-1.pooler.supabase.com:5432/postgres',
      'brackets removed, placeholder left readable'
    );
    assert.equal(db.inspectConnection(cleaned).placeholderPassword, true);
    assert.match(String(db.diagnoseConnection('password authentication failed', withPlaceholder)), /placeholder/i);
  });

  fs.rmSync(dataDir, { recursive: true, force: true });
  await durable.closeDurable();
  db.setDurableProviderForTests(undefined);
  storeModule.resetStoreForTests();

  console.log(
    `✓ Database invariants verified (row-per-reader storage, diffed transactional writes, account guard, legacy import, ${passed} checks).`
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
