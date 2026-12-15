/**
 * The whole surface, against a running server.
 *
 * `npm test` proves the rules; this proves the routes. It registers an account,
 * drives every endpoint a client uses, and checks the answers are the ones the
 * apps rely on — a challenge join that reports `joined`, a turn-less e-reader
 * session that comes back graded rather than refused, an export that carries the
 * evidence, a delete that really deletes.
 *
 * Usage:  npm run dev   (in one terminal)
 *         npm run smoke (in another)
 *
 * Env: SMOKE_BASE_URL (default http://127.0.0.1:3000), SMOKE_VERBOSE=1 to print
 * every check rather than only the failures.
 */

const BASE = (process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const VERBOSE = process.env.SMOKE_VERBOSE === '1';

let cookie = '';
let checks = 0;
const failures: string[] = [];

type Reply = { status: number; text: string; headers: Headers; json: () => any };

async function call(
  path: string,
  body?: unknown,
  method: 'GET' | 'POST' | 'DELETE' = body === undefined ? 'GET' : 'POST'
): Promise<Reply> {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie && /booklit/i.test(setCookie)) cookie = setCookie.split(';')[0];
  const text = await response.text();
  return {
    status: response.status,
    text,
    headers: response.headers,
    json: () => {
      try {
        return JSON.parse(text);
      } catch {
        return {};
      }
    },
  };
}

function expect(label: string, got: unknown, want: unknown): void {
  checks += 1;
  const ok = typeof want === 'function' ? Boolean((want as (value: unknown) => boolean)(got)) : got === want;
  if (!ok) failures.push(`${label}: got ${JSON.stringify(got)}, wanted ${String(want)}`);
  if (VERBOSE || !ok) console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${JSON.stringify(got)}`);
}

async function main() {
  const stamp = String(Date.now()).slice(-6);
  const handle = `smoke${stamp}`;

  // ---- a server to talk to --------------------------------------------------
  const health = await call('/api/health');
  if (health.status !== 200) {
    console.error(`No server at ${BASE} (health answered ${health.status}). Start one with \`npm run dev\`.`);
    process.exit(1);
  }
  expect('health', health.status, 200);
  expect('auth providers', (await call('/api/auth/providers')).status, 200);

  // ---- an account -----------------------------------------------------------
  const registration = {
    email: `${handle}@booklit.test`,
    username: handle,
    displayName: 'Smoke Tester',
    password: 'paper-ink-42',
    timezone: 'UTC',
    goalType: 'minutes_day',
    goalTarget: 30,
    preferredGenres: ['literary_fiction'],
  };
  const registered = await call('/api/auth/register', registration);
  expect('register', registered.status, 200);
  const userId = registered.json().user?.id as string;
  expect('register returns an id', typeof userId === 'string' && userId.length > 0, true);

  const duplicate = await call('/api/auth/register', registration);
  expect('a duplicate account is refused', duplicate.status >= 400 && duplicate.status < 500, true);
  expect('sign in with @username', (await call('/api/auth/token', { identifier: `@${handle}`, password: 'paper-ink-42' })).status, 200);

  // ---- the shelf ------------------------------------------------------------
  const added = await call('/api/books', {
    action: 'add',
    title: 'Smoke, or "Prose"',
    author: 'A Reader',
    pageCount: 320,
    genre: ['literary_fiction'],
    difficulty: 3,
  });
  expect('add a book', added.status, 200);
  const book = added.json().book;
  expect('a new book starts unread', book.current_page, 0);

  const updated = await call('/api/books', {
    action: 'update',
    bookId: book.id,
    status: 'reading',
    currentPage: 12,
    rating: 4,
  });
  expect('update a book', updated.status, 200);
  expect('the page is kept', updated.json().book.current_page, 12);

  // ---- scoring: honest and dishonest shapes ---------------------------------
  // Sessions run "now minus thirty minutes", not a fixed date: the signed checks
  // below are only honoured inside a session's own window, so the window has to be
  // the one the checks were actually taken in.
  const nowMs = Date.now();
  const scoredAt = {
    startedAt: new Date(nowMs - 30 * 60_000).toISOString(),
    endedAt: new Date(nowMs).toISOString(),
    monotonicSeconds: 1800,
  };
  const score = (payload: Record<string, unknown>) =>
    call('/api/sessions/score', { bookId: book.id, ...scoredAt, ...payload });

  const gaps = [34, 71, 52, 96, 41, 63, 88, 47, 74, 39, 58, 102, 45, 67, 54, 81];
  const turns = (() => {
    const list: { at: number; page: number }[] = [];
    let at = 60;
    for (let i = 0; i < gaps.length; i += 1) {
      list.push({ at, page: 13 + i });
      at += gaps[i];
    }
    return list;
  })();
  const anchors = [
    { page: 14, text: 'the harbour was still that morning', at: 420 },
    { page: 21, text: 'she counted the stairs twice', at: 1260 },
  ];

  const sealed = await score({
    medium: 'ebook',
    startPage: 12,
    endPage: 12,
    ereader: { wallSeconds: 1800, foregroundSeconds: 1740, pageTurns: turns, anchors, probes: { asked: 3, passed: 3 } },
  });
  const sealedSession = sealed.json().session;
  expect('a percent-only e-reader scores', sealed.status, 200);
  expect('a percent-only e-reader verifies', sealedSession?.verified, true);
  expect('its seal is sealed', sealedSession?.evidence?.ereaderSeal?.verdict, 'sealed');
  expect('its turns are recorded as pages', sealedSession?.end_page - sealedSession?.start_page, 16);

  const walkAway = await score({
    medium: 'ebook',
    startPage: 12,
    endPage: 12,
    ereader: { wallSeconds: 1800, foregroundSeconds: 1740, pageTurns: [], anchors: [], probes: { asked: 3, passed: 0 } },
  });
  expect('a walk-away is graded, not refused', walkAway.status, 200);
  expect('a walk-away does not verify', walkAway.json().session?.verified, false);
  expect('a walk-away credits nothing', Math.round(walkAway.json().session?.actual_minutes ?? -1), 0);

  const mashed = await score({
    medium: 'ebook',
    startPage: 12,
    endPage: 12,
    ereader: {
      wallSeconds: 1800,
      foregroundSeconds: 1740,
      pageTurns: turns,
      anchors: [
        { page: 14, text: 'asdf asdf asdf asdf', at: 420 },
        { page: 21, text: 'zzzzzzzzzzzzzzzz', at: 1260 },
      ],
      probes: { asked: 3, passed: 3 },
    },
  });
  expect('mashed checkpoints are graded', mashed.status, 200);
  expect('mashed checkpoints thin the seal', mashed.json().session?.evidence?.ereaderSeal?.verdict, 'thin');
  expect('mashed checkpoints do not verify', mashed.json().session?.verified, false);

  // The client's own numbers have to agree: a seal that credits nearly two hours
  // inside a six-minute session is credit for six minutes, unverified, flagged.
  const inflated = await call('/api/sessions/score', {
    bookId: book.id,
    medium: 'ebook',
    startPage: 12,
    endPage: 12,
    startedAt: '2026-12-10T11:00:00Z',
    endedAt: '2026-12-10T11:06:00Z',
    monotonicSeconds: 7200,
    ereader: {
      wallSeconds: 7200,
      foregroundSeconds: 7200,
      pageTurns: Array.from({ length: 8 }, (_, i) => ({ at: i * 900, page: 13 })),
      anchors: [
        { page: 13, text: 'the harbour was still that morning', at: 900 },
        { page: 14, text: 'she counted the stairs twice', at: 5400 },
      ],
      probes: { asked: 0, passed: 0 },
    },
  });
  expect('an inflated seal scores', inflated.status, 200);
  expect('an inflated seal credits only the session span', Math.round(inflated.json().session?.actual_minutes ?? 0), 6);
  expect('an inflated seal is not verified', inflated.json().session?.verified, false);
  expect(
    'an inflated seal is flagged as a clock anomaly',
    JSON.stringify(inflated.json().session?.flags_json ?? []).includes('clock_anomaly'),
    true
  );

  // ---- Seal 2: a metronome, a second device, a canned line -------------------
  // The history these rules read is what the reader's record holds, so a scored
  // session has to be pushed up the way a real client pushes it.
  const pushSession = (session: Record<string, any>) =>
    call('/api/sync', {
      items: [
        {
          id: session.id,
          entity: 'session',
          operation: 'upsert',
          user_id: userId,
          payload: session,
          queued_at: new Date().toISOString(),
        },
      ],
    });
  await pushSession(sealedSession);

  // Sixteen page turns at exactly 45 seconds. Every number is human; the pattern
  // is not, and the seal must say so.
  const metronome = await score({
    medium: 'ebook',
    startPage: 12,
    endPage: 12,
    ereader: {
      wallSeconds: 800,
      foregroundSeconds: 780,
      pageTurns: Array.from({ length: 16 }, (_, i) => ({ at: 40 + i * 45, page: 13 + i })),
      anchors: [
        { page: 15, text: 'the tide came in without a sound', at: 300 },
        { page: 21, text: 'he counted the stairs twice', at: 620 },
      ],
      probes: { asked: 2, passed: 2 },
    },
  });
  expect('a metronome scores', metronome.status, 200);
  expect(
    'a metronome is refused a seal',
    metronome.json().session?.evidence?.ereaderSeal?.verdict,
    'thin'
  );
  expect('a metronome does not verify', metronome.json().session?.verified, false);

  // Two devices at once: this session overlaps one already verified, so it
  // cannot verify however clean its own proof is.
  const doubleBooked = await score({
    medium: 'ebook',
    startPage: 12,
    endPage: 12,
    // Ten minutes into the session already scored above, and past its end: the two
    // overlap by twenty minutes, which no single reader can do.
    startedAt: new Date(nowMs - 20 * 60_000).toISOString(),
    endedAt: new Date(nowMs + 10 * 60_000).toISOString(),
    ereader: { wallSeconds: 1800, foregroundSeconds: 1740, pageTurns: turns, anchors: [
      { page: 16, text: 'the lamps were lit along the quay', at: 500 },
      { page: 23, text: 'nobody spoke until the rain stopped', at: 1300 },
    ], probes: { asked: 3, passed: 3 } },
  });
  expect('a double-booked session scores', doubleBooked.status, 200);
  expect('a double-booked session does not verify', doubleBooked.json().session?.verified, false);
  expect(
    'a double-booked session is flagged',
    JSON.stringify(doubleBooked.json().session?.flags_json ?? []).includes('double_booked'),
    true
  );

  // A recall line that already answered two earlier sessions is canned.
  const cannedLine = { pages: [14, 21], text: 'the harbour was still that morning' };
  for (const at of ['2026-12-08T08:00:00Z', '2026-12-09T08:00:00Z']) {
    const prior = await score({
      medium: 'ebook',
      startPage: 12,
      endPage: 12,
      startedAt: at,
      endedAt: new Date(Date.parse(at) + 30 * 60_000).toISOString(),
      ereader: {
        wallSeconds: 1800,
        foregroundSeconds: 1740,
        pageTurns: turns,
        anchors: [
          { page: cannedLine.pages[0], text: cannedLine.text, at: 420 },
          { page: cannedLine.pages[1], text: 'she counted the stairs twice', at: 1260 },
        ],
        probes: { asked: 3, passed: 3 },
      },
    });
    await pushSession(prior.json().session);
  }
  const recycled = await score({
    medium: 'ebook',
    startPage: 12,
    endPage: 12,
    startedAt: '2026-12-11T09:00:00Z',
    endedAt: '2026-12-11T09:30:00Z',
    ereader: {
      wallSeconds: 1800,
      foregroundSeconds: 1740,
      pageTurns: turns,
      anchors: [
        { page: cannedLine.pages[0], text: cannedLine.text, at: 420 },
        { page: cannedLine.pages[1], text: 'the ferry left before six', at: 1260 },
      ],
      probes: { asked: 3, passed: 3 },
    },
  });
  expect('a session with a canned line scores', recycled.status, 200);
  expect('a canned line does not verify', recycled.json().session?.verified, false);
  expect(
    'a canned line is flagged',
    JSON.stringify(recycled.json().session?.flags_json ?? []).includes('recycled_anchor'),
    true
  );
  expect(
    'the line itself is not stored, only its fingerprint',
    JSON.stringify(recycled.json().session?.ereader_anchors ?? []).includes('harbour'),
    false
  );

  expect(
    'a paper session that did not move is refused',
    (await score({ medium: 'physical', startPage: 12, endPage: 12 })).status,
    400
  );

  const typed = await score({
    medium: 'physical',
    startPage: 20,
    endPage: 44,
    startLine: 'The morning came up over the harbour wall',
    endLine: 'and the boats were already out on the water',
  });
  expect('a typed-lines session scores', typed.status, 200);
  expect('typed lines are not a scan', typed.json().session?.verified, false);
  expect('typed lines still credit minutes', (typed.json().session?.actual_minutes ?? 0) > 0, true);
  expect(
    'the evidence is stored beside the session',
    Object.keys(typed.json().session?.evidence ?? {}).sort().join(','),
    'comprehension,digital,ereaderSeal,scan'
  );

  // ---- sync -----------------------------------------------------------------
  const now = '2026-12-10T09:30:00Z';
  const item = (entity: string, payload: Record<string, unknown>) => ({
    id: payload.id,
    user_id: userId,
    entity,
    operation: 'upsert',
    payload,
    created_at: now,
    attempts: 0,
  });
  const synced = await call('/api/sync', {
    items: [
      item('session', sealedSession),
      item('book', sealed.json().book),
      item('note', {
        id: `note-${stamp}`,
        user_id: userId,
        kind: 'sticky',
        title: 'Smoke',
        body: 'A note that should travel.',
        color: 'ochre',
        pinned: false,
        created_at: now,
        updated_at: now,
      }),
      item('profile', {
        id: userId,
        display_name: 'Smoke Tester II',
        bio: 'Reads at night',
        profile_visibility: 'readers',
        reading_goal_target: 45,
      }),
    ],
  });
  expect('sync accepts a mixed batch', synced.status, 200);

  const bucket = (await call('/api/sync')).json().syncedSnapshot ?? {};
  expect('the session is stored', Boolean(bucket.sessions?.[sealedSession.id]), true);
  expect('the note is stored', Boolean(bucket.notes?.[`note-${stamp}`]), true);
  expect('the profile is written', bucket.profile?.reading_goal_target, 45);

  // ---- the archive ----------------------------------------------------------
  const archiveReply = await call('/api/account/export?format=json');
  const archive = archiveReply.json();
  expect('export json', archiveReply.status, 200);
  expect(
    'export names the file',
    /booklit-archive-\d{4}-\d{2}-\d{2}\.json/.test(archiveReply.headers.get('content-disposition') ?? ''),
    true
  );
  expect('export counts the session', (archive.totals?.sessions ?? 0) >= 1, true);
  expect('export carries the evidence', Boolean(archive.sessions?.[0]?.evidence), true);
  expect('export carries the scanned page index', typeof archive.scanIndex, 'object');
  expect('export counts the note', (archive.totals?.notes ?? 0) >= 1, true);
  expect('export names the reader', archive.account?.id, userId);

  const csv = await call('/api/account/export?format=csv');
  expect('export csv', csv.status, 200);
  expect('the csv has a header and a row', csv.text.trim().split('\n').length >= 2, true);
  expect('export refuses an unknown format', (await call('/api/account/export?format=xml')).status, 400);

  // ---- and back in again -----------------------------------------------------
  // A backup you cannot load is not a backup. A second reader loads the first
  // reader's file, and the file has to bring back the rows without bringing back
  // the account: the id, the email and the username are the signed-in reader's.
  const firstCookie = cookie;
  const otherHandle = `smoke${stamp}b`;
  const otherRegistration = await call('/api/auth/register', {
    ...registration,
    email: `${otherHandle}@booklit.test`,
    username: otherHandle,
    displayName: 'Second Shelf',
  });
  expect('register a second reader', otherRegistration.status, 200);
  const otherId = otherRegistration.json().user?.id as string;

  const restored = await call('/api/account/import', archive);
  expect('restore accepts the archive the export wrote', restored.status, 200);
  expect('restore reports the sessions it wrote', (restored.json().restored?.sessions ?? 0) >= 1, true);
  expect('restore counts idless rows instead of guessing ids', typeof restored.json().skipped, 'number');

  const otherBucket = (await call('/api/sync')).json().syncedSnapshot ?? {};
  const restoredSession = Object.values(otherBucket.sessions ?? {})[0] as
    | Record<string, any>
    | undefined;
  expect('the session is on the new shelf', Boolean(restoredSession), true);
  expect('and belongs to the reader who loaded it', restoredSession?.user_id, otherId);
  expect('the evidence travels with the restored session', typeof restoredSession?.evidence, 'object');
  expect('the note comes back too', Object.keys(otherBucket.notes ?? {}).length >= 1, true);
  expect('the archive cannot rename the account', otherBucket.profile?.username, otherHandle);
  expect('the archive cannot take over the email', otherBucket.profile?.email, `${otherHandle}@booklit.test`);
  expect('but the preference it may carry does come back', otherBucket.profile?.reading_goal_target, 45);

  expect(
    'restore refuses a damaged block',
    (await call('/api/account/import', { archiveVersion: 1, sessions: 'not a list' })).status,
    400
  );
  expect(
    'restore refuses a newer archive',
    (await call('/api/account/import', { ...archive, archiveVersion: 2 })).status,
    400
  );

  // Back to the first reader: the second shelf was only a place to restore into.
  await call('/api/sync', undefined, 'DELETE');
  cookie = firstCookie;
  expect('the first reader is still signed in', (await call('/api/sync')).status, 200);

  // ---- discovery ------------------------------------------------------------
  const discovery = await call('/api/discover?limit=4');
  const found = discovery.json();
  expect('discover', discovery.status, 200);
  expect('discover answers with taste and lists', Boolean(found.taste) && Array.isArray(found.books), true);

  // ---- the arena ------------------------------------------------------------
  const created = await call('/api/challenges', {
    action: 'create',
    title: 'Smoke Challenge',
    description: 'Ten minutes a day',
    metric: 'verified_minutes',
    targetValue: 120,
    durationDays: 7,
  });
  expect('create a challenge', created.status, 200);
  const challenge = created.json().challenge;

  const joined = await call('/api/challenges', { action: 'join', challengeId: challenge.id });
  expect('join a challenge', joined.status, 200);
  expect('a join answers with the truth', joined.json().joined, true);

  const challenges = await call('/api/challenges');
  expect('list challenges', challenges.status, 200);
  expect(
    'the challenge shows me among its readers',
    (challenges.json().challenges ?? []).some((row: any) =>
      (row.participants ?? []).some((p: any) => p.userId === userId)
    ),
    true
  );

  expect('list duels', (await call('/api/duels')).status, 200);
  const selfDuel = await call('/api/duels', {
    action: 'create',
    invitedUsername: handle,
    title: 'A duel with myself',
    metric: 'verified_minutes',
    targetValue: 60,
    durationHours: 24,
  });
  expect('a duel with yourself is refused', selfDuel.status >= 400, true);

  // ---- the desk -------------------------------------------------------------
  const feed = (await call('/api/social')).json();
  expect('the feed answers', Array.isArray(feed.activityFeed), true);

  // The desk is shared, so find *my* line on it rather than assuming the newest
  // one is mine. A spark is an endorsement; nobody endorses themselves.
  const myEvent = (feed.activityFeed ?? []).find((event: any) => event.actorUserId === userId);
  expect('my verified session reaches the desk', Boolean(myEvent), true);
  if (myEvent) {
    expect(
      'nobody sparks their own session',
      (await call('/api/social', { action: 'toggle_spark', eventId: myEvent.id })).status,
      403
    );
  }

  expect(
    'live-watch opens a room',
    (await call('/api/live-watch', { action: 'create', title: 'Smoke Room', targetMinutes: 30 })).status,
    200
  );

  // A transcript with no audio is not a voice check: the route must say so
  // rather than pass it.
  const speech = await verifySpeech('the harbour was still that morning');
  expect('speech verification answers', speech.status, 200);
  expect('a transcript alone is not a pass', speech.json().result === 'pass', false);
  expect('no audio was processed', speech.json().audioBytesProcessed, 0);

  // ---- long reading needs memory --------------------------------------------
  const longTurns = Array.from({ length: 40 }, (_, i) => ({
    at: 60 + i * (55 + ((i * 37) % 41)),
    page: 13 + i,
  }));
  // A real fifty minutes: the seal is capped by the session's own monotonic
  // clock, so a long session has to be long in the timestamps too.
  const longClock = {
    startedAt: new Date(nowMs - 50 * 60_000).toISOString(),
    endedAt: new Date(nowMs).toISOString(),
    monotonicSeconds: 3000,
  };
  const longNoRecall = await score({
    ...longClock,
    medium: 'ebook',
    startPage: 12,
    endPage: 52,
    ereader: { wallSeconds: 3000, foregroundSeconds: 2950, pageTurns: longTurns, anchors: [], probes: { asked: 4, passed: 4 } },
  });
  expect('fifty minutes without recall scores', longNoRecall.status, 200);
  expect(
    'fifty minutes without recall is thin, not sealed',
    longNoRecall.json().session?.evidence?.ereaderSeal?.verdict,
    'thin'
  );
  const longWithRecall = await score({
    ...longClock,
    medium: 'ebook',
    startPage: 12,
    endPage: 52,
    ereader: {
      wallSeconds: 3000,
      foregroundSeconds: 2950,
      pageTurns: longTurns,
      anchors: [
        { page: 18, text: 'the ferry left before the fog lifted', at: 900 },
        { page: 33, text: 'nobody had painted the shutters since spring', at: 2400 },
      ],
      probes: { asked: 4, passed: 4 },
    },
  });
  expect(
    'fifty minutes with two recalled lines is sealed',
    longWithRecall.json().session?.evidence?.ereaderSeal?.verdict,
    'sealed'
  );

  // ---- a book has a last page -----------------------------------------------
  // The book in this run has 320 pages. A session that ends on page 400 has read
  // something, but not this book, and the seal must refuse it rather than shave.
  const pastTheEnd = await score({
    medium: 'ebook',
    startPage: 300,
    endPage: 400,
    ereader: { wallSeconds: 1500, foregroundSeconds: 1400, pageTurns: turns, anchors, probes: { asked: 2, passed: 2 } },
  });
  expect('a page past the last one still scores', pastTheEnd.status, 200);
  expect('a page past the last one does not verify', pastTheEnd.json().session?.verified, false);
  expect(
    'the seal rejects a page that does not exist',
    pastTheEnd.json().session?.evidence?.ereaderSeal?.verdict,
    'reject'
  );
  expect(
    'the impossibility is flagged',
    JSON.stringify(pastTheEnd.json().session?.flags_json ?? []).includes('past_the_last_page'),
    true
  );
  expect(
    'a claim past the last page is not credited',
    Math.round(pastTheEnd.json().session?.actual_minutes ?? -1),
    0
  );

  // ---- the passage check: set by the server, answered by the reader ---------
  // Seed a page the reader really scanned. The question is cut from this text on
  // the server, which is the whole point: the client never supplies the passage,
  // so it cannot supply a passage it already knows the answer to.
  const scannedPage =
    'The harbour at dusk filled with the smell of tar and cold rope. Sailors argued ' +
    'about the tide while the lighthouse keeper counted lanterns, and the harbourmaster ' +
    'wrote every arrival in a ledger bound in green cloth. Nobody in the town could ' +
    'remember a winter when the water stayed so still, and the ledger recorded it plainly.';
  const seeded = await call('/api/verify/scan', {
    bookId: book.id,
    expectedPage: 6,
    detectedPage: 6,
    observedText: scannedPage,
    ocrConfidence: 0.92,
  });
  expect('a page scan is judged', seeded.status, 200);

  const check = await call('/api/verify/comprehension-challenge', { bookId: book.id, page: 12 });
  expect('a passage check is offered', check.status, 200);
  const checkBody = check.json();
  expect('the check has a signed token', typeof checkBody.token === 'string' && checkBody.token.length > 40, true);
  expect('the check has three choices', (checkBody.options ?? []).length, 3);
  expect('the check asks about the page that was scanned', checkBody.page, 6);
  // The key must not travel with the question, or every later answer is free.
  expect('the answer is not in the response', /correctIndex|correct_index|answerIndex/.test(check.text), false);

  const answerCheck = (token: string, chosenIndex: number) =>
    call('/api/verify/comprehension-answer', { token, chosenIndex, bookId: book.id });

  const firstChoice = await answerCheck(checkBody.token, 0);
  expect('an answer is judged', firstChoice.status, 200);
  expect('the verdict is a pass or a fail', ['pass', 'fail'].includes(firstChoice.json().verdict), true);
  expect(
    'the right index is not handed back',
    /correctIndex|correct_index|answerIndex/.test(firstChoice.text),
    false
  );

  // Exactly one of the three choices is the word on the page, and the server is
  // the only one that knows which.
  const outcomes = [] as boolean[];
  for (let index = 0; index < 3; index += 1) {
    outcomes.push(Boolean((await answerCheck(checkBody.token, index)).json().passed));
  }
  expect('exactly one choice answers the check', outcomes.filter(Boolean).length, 1);
  const rightIndex = outcomes.findIndex(Boolean);

  const forged = await answerCheck('not.a-token', 0);
  expect('a forged check is refused', forged.status, 400);

  // A passed check is worth trust, a missed one is a flag, and neither can be
  // claimed without the token the server signed.
  const withPass = await score({
    medium: 'ebook',
    startPage: 4,
    endPage: 12,
    ereader: { wallSeconds: 1500, foregroundSeconds: 1400, pageTurns: turns, anchors, probes: { asked: 2, passed: 2 } },
    comprehension: { token: checkBody.token, chosenIndex: rightIndex },
  });
  expect('a scored session with a passed check', withPass.status, 200);
  expect(
    'a passed check is not flagged as missed',
    JSON.stringify(withPass.json().session?.flags_json ?? []).includes('comprehension_missed'),
    false
  );
  expect('the check is recorded on the session', withPass.json().session?.evidence?.comprehension?.page, 6);

  const withMiss = await score({
    medium: 'ebook',
    startPage: 4,
    endPage: 12,
    ereader: { wallSeconds: 1500, foregroundSeconds: 1400, pageTurns: turns, anchors, probes: { asked: 2, passed: 2 } },
    comprehension: { token: checkBody.token, chosenIndex: (rightIndex + 1) % 3 },
  });
  expect(
    'a missed check is flagged',
    JSON.stringify(withMiss.json().session?.flags_json ?? []).includes('comprehension_missed'),
    true
  );
  expect(
    'a missed check costs trust',
    (withMiss.json().session?.trust_score ?? 0) < (withPass.json().session?.trust_score ?? 0),
    true
  );

  const withForged = await score({
    medium: 'ebook',
    startPage: 4,
    endPage: 12,
    ereader: { wallSeconds: 1500, foregroundSeconds: 1400, pageTurns: turns, anchors, probes: { asked: 2, passed: 2 } },
    comprehension: { token: 'forged.token', chosenIndex: 0 },
  });
  expect('a forged check is ignored, not failed', withForged.status, 200);
  expect(
    'a forged check earns nothing',
    JSON.stringify(withForged.json().session?.flags_json ?? []).includes('comprehension_missed'),
    false
  );
  expect('a forged check is not recorded', withForged.json().session?.evidence?.comprehension ?? null, null);

  // ---- the voice check: heard here, signed here -----------------------------
  // A reader who says a passage out loud, at a natural pace, for a few seconds.
  // The server compares it with the line it expects and signs a receipt; scoring
  // then believes the receipt, never the client's retelling of it.
  const passage = 'the harbour was still that morning and nobody had painted the shutters since spring';
  const spoken = await verifySpeech(passage, passage, 6.5);
  expect('a spoken passage is judged', spoken.status, 200);
  expect('a natural reading passes', spoken.json().result, 'pass');
  const voiceReceipt = spoken.json().receipt as string | null;
  expect('a pass is signed into a receipt', typeof voiceReceipt === 'string' && voiceReceipt.length > 40, true);

  // The same session three ways: with the receipt, without it, and with a made-up
  // one. The receipt is the only difference between the first two.
  const voiceBody = {
    ...longClock,
    medium: 'ebook' as const,
    startPage: 12,
    endPage: 52,
    ereader: { wallSeconds: 3000, foregroundSeconds: 2950, pageTurns: longTurns, anchors, probes: { asked: 4, passed: 4 } },
  };
  const noVoice = await score(voiceBody);
  const withVoice = await score({ ...voiceBody, voiceReceipt });
  const forgedVoice = await score({ ...voiceBody, voiceReceipt: 'forged.receipt' });

  expect('a voice check scores', withVoice.status, 200);
  expect(
    'a spoken passage earns trust',
    (withVoice.json().session?.trust_score ?? 0) > (noVoice.json().session?.trust_score ?? 0),
    true
  );
  expect(
    'a spoken passage is not flagged',
    JSON.stringify(withVoice.json().session?.flags_json ?? []).includes('voice_'),
    false
  );

  // A receipt is a signature, not a password: a made-up one buys nothing and
  // costs nothing, because a client that cannot produce a check has not failed one.
  expect('a forged voice receipt does not fail the session', forgedVoice.status, 200);
  expect(
    'a forged voice receipt earns nothing',
    forgedVoice.json().session?.trust_score ?? 0,
    noVoice.json().session?.trust_score ?? 0
  );
  expect(
    'a forged voice receipt is not flagged as a voice problem',
    JSON.stringify(forgedVoice.json().session?.flags_json ?? []).includes('voice_failed'),
    false
  );

  // ---- a check belongs to the reading it was taken during -------------------
  // The same signed passage check, attached to an hour-old session, must earn
  // nothing: otherwise one pass would pay out all evening.
  const staleWindow = await score({
    startedAt: new Date(nowMs - 3 * 60 * 60_000).toISOString(),
    endedAt: new Date(nowMs - 2 * 60 * 60_000).toISOString(),
    monotonicSeconds: 3600,
    medium: 'ebook',
    startPage: 4,
    endPage: 12,
    ereader: { wallSeconds: 1500, foregroundSeconds: 1400, pageTurns: turns, anchors, probes: { asked: 2, passed: 2 } },
    comprehension: { token: checkBody.token, chosenIndex: rightIndex },
  });
  expect('a stale check still scores', staleWindow.status, 200);
  expect(
    'a check from another hour earns nothing',
    staleWindow.json().session?.evidence?.comprehension ?? null,
    null
  );

  // ---- authorisation --------------------------------------------------------
  const anonymous = await fetch(BASE + '/api/sync');
  expect('sync needs a session', anonymous.status, 401);
  const anonymousExport = await fetch(BASE + '/api/account/export?format=json');
  expect('export needs a session', anonymousExport.status, 401);
  const anonymousImport = await fetch(BASE + '/api/account/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ archiveVersion: 1, sessions: [] }),
  });
  expect('restore needs a session', anonymousImport.status, 401);

  // ---- and the end of it ----------------------------------------------------
  const deleted = await call('/api/sync', undefined, 'DELETE');
  expect('delete the account', deleted.status, 200);
  expect('export after delete', (await call('/api/account/export?format=json')).status, 401);
  expect('sync after delete', (await call('/api/sync')).status, 401);

  console.log('');
  if (failures.length > 0) {
    console.log(`${checks - failures.length}/${checks} checks passed.`);
    for (const line of failures) console.log(`  - ${line}`);
    process.exit(1);
  }
  console.log(`✓ ${checks} API checks passed against ${BASE}.`);
}

/**
 * The speech route takes multipart, not JSON: the real client sends a clip and a
 * transcript. Here the transcript stands alone, which the route must judge
 * inconclusive rather than passed.
 */
async function verifySpeech(expected: string, transcript = expected, seconds = 6.5): Promise<Reply> {
  const boundary = `----smoke${Date.now()}`;
  const fields: Record<string, string> = {
    expectedText: expected,
    transcript,
    durationSeconds: String(seconds),
  };
  const payload =
    Object.entries(fields)
      .map(([name, value]) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`)
      .join('') + `--${boundary}--\r\n`;

  const response = await fetch(BASE + '/api/verify-speech', {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: payload,
  });
  const text = await response.text();
  return {
    status: response.status,
    text,
    headers: response.headers,
    json: () => {
      try {
        return JSON.parse(text);
      } catch {
        return {};
      }
    },
  };
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
