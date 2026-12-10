/**
 * Headless UI smoke test (jsdom + fake IndexedDB).
 *
 * Renders the real provider, auth screen and Add Book modal against a running
 * dev server and asserts the flows a reader actually touches: sign-in screen
 * renders, Add Book opens (regression guard for the hook-order crash), search
 * returns results, and picking one writes the book to the library.
 *
 * Run the app first: `npm run dev`, then `npx tsx scripts/verify-ui.tsx`.
 */
import assert from 'node:assert/strict';

// jsdom 31 pulls undici 8, whose zstd interceptor needs `zlib.createZstdDecompress`
// — Node 22.8 and later. On Node 20 the import dies with "Cannot read properties of
// undefined (reading 'bind')", which says nothing useful, so say the useful thing.
const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor < 22) {
  console.error(
    `This UI smoke needs Node 22 or newer (running ${process.versions.node}). ` +
      'jsdom 31 depends on undici 8, which uses zstd APIs older Node lacks. ' +
      'The app itself runs on Node 20; only this test needs the newer runtime.'
  );
  process.exit(1);
}

// Required, not imported: the guard above has to run before jsdom is loaded, and
// this script is compiled to CommonJS where top-level await is not available.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { JSDOM } = require('jsdom') as typeof import('jsdom');

// Backs IndexedDB (Dexie) inside jsdom for this smoke test.
import 'fake-indexeddb/auto';

const BASE = process.env.BOOKLIT_TEST_BASE || 'http://127.0.0.1:3000';

async function main() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: BASE,
    pretendToBeVisual: true,
  });

  const { window } = dom;
  const g = globalThis as unknown as Record<string, unknown>;

  const define = (key: string, value: unknown) =>
    Object.defineProperty(g, key, { value, configurable: true, writable: true });

  define('window', window);
  define('document', window.document);
  define('navigator', window.navigator);
  define('HTMLElement', window.HTMLElement);
  define('HTMLInputElement', window.HTMLInputElement);
  define('Node', window.Node);
  define('Event', window.Event);
  define('KeyboardEvent', window.KeyboardEvent);
  define('MouseEvent', window.MouseEvent);
  define('getComputedStyle', window.getComputedStyle.bind(window));
  define('localStorage', window.localStorage);
  define('sessionStorage', window.sessionStorage);
  define('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0));
  define('cancelAnimationFrame', (id: number) => clearTimeout(id));
  define('IS_REACT_ACT_ENVIRONMENT', true);

  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;

  // jsdom has no fetch, and the app calls same-origin relative URLs. A tiny
  // cookie jar makes the harness behave like a browser so session-protected
  // routes (/api/sync) really authenticate.
  const realFetch = globalThis.fetch;
  const jar = new Map<string, string>();
  define('fetch', (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const absolute = url.startsWith('http') ? url : `${BASE}${url}`;

    const headers = new Headers(init?.headers);
    if (jar.size > 0) {
      headers.set('cookie', Array.from(jar, ([k, v]) => `${k}=${v}`).join('; '));
    }

    const res = await realFetch(absolute, { ...init, headers });
    for (const raw of res.headers.getSetCookie?.() ?? []) {
      const pair = raw.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (!value) jar.delete(name);
      else jar.set(name, value);
    }
    return res;
  }) as typeof fetch);

  // fake-indexeddb installs itself on `window` when one exists; Dexie reads the
  // bare globals, so mirror them.
  const w = window as unknown as Record<string, unknown>;
  for (const key of ['indexedDB', 'IDBKeyRange', 'IDBFactory', 'IDBDatabase', 'IDBTransaction', 'IDBRequest']) {
    if (w[key]) define(key, w[key]);
  }

  const React = (await import('react')).default;
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { BooklitProvider, useBooklit } = await import('../src/context/BooklitContext');
  const { AuthLandingScreen } = await import('../src/components/AuthLandingScreen');
  const { AddBookModal } = await import('../src/components/AddBookModal');
  const { SocialView } = await import('../src/components/views/SocialView');
  const { ToastHost } = await import('../src/components/ToastHost');
  const { RecoveryCodeHost } = await import('../src/components/RecoveryCodeHost');

  const consoleErrors: string[] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => {
    consoleErrors.push(args.map(String).join(' '));
    originalError(...args);
  };

  type Ctx = ReturnType<typeof useBooklit>;
  let ctx: Ctx | null = null;

  function Probe() {
    ctx = useBooklit();
    return React.createElement('div', null, `books:${ctx.books.length}`);
  }

  function App() {
    const c = useBooklit();
    return React.createElement(
      'div',
      null,
      c.ready && !c.user ? React.createElement(AuthLandingScreen) : null,
      c.ready && c.user ? React.createElement(SocialView) : null,
      React.createElement(AddBookModal),
      React.createElement(ToastHost),
      React.createElement(RecoveryCodeHost),
      React.createElement(Probe)
    );
  }

  const root = createRoot(window.document.getElementById('root')!);
  await act(async () => {
    root.render(React.createElement(BooklitProvider, null, React.createElement(App)));
  });

  const waitFor = async (predicate: () => boolean, label: string, timeoutMs = 15000) => {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (predicate()) return;
      // let React, Dexie and network promises settle
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 60));
      });
    }
    throw new Error(`Timed out waiting for ${label}`);
  };

  const byText = (text: string) =>
    Array.from(window.document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes(text)
    );

  // 1. Auth screen renders (with the Google entry point)
  await waitFor(() => Boolean(byText('Sign in')), 'auth screen');
  assert.ok(byText('Continue with Google'), 'Google button must be on the sign-in card');
  assert.ok(byText('Forgot password?'), 'Forgot password link must be present');
  assert.ok(byText('Create account'), 'the sign-up tab must be reachable');

  // 1b. Google on an unconfigured deployment explains itself instead of leaving
  //     the reader on a broken redirect.
  const providers = (await (await fetch('/api/auth/providers')).json()) as {
    google?: { configured?: boolean; redirectUri?: string | null };
  };
  if (!providers.google?.configured) {
    await act(async () => {
      byText('Continue with Google')!.dispatchEvent(
        new window.MouseEvent('click', { bubbles: true })
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    await waitFor(
      () => (window.document.body.textContent || '').includes('not enabled on this deployment'),
      'Google setup hint'
    );
    assert.ok(
      (window.document.body.textContent || '').includes('/api/auth/google/callback'),
      'the hint must show the exact redirect URI to whitelist'
    );
  }

  // 1c. Forgot password opens the email reset form and can go back
  await act(async () => {
    byText('Forgot password?')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  await waitFor(() => Boolean(byText('Email me a reset link')), 'forgot-password form');
  await act(async () => {
    byText('Back to sign in')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  await waitFor(() => Boolean(byText('Sign in')), 'back to sign-in');

  // 1d. The recovery-code tab is a first-class reset path, not hidden text
  await act(async () => {
    byText('Forgot password?')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  await waitFor(() => Boolean(byText('Recovery code')), 'recovery-code tab');
  await act(async () => {
    byText('Recovery code')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  assert.ok(
    window.document.querySelector('input[placeholder="BLIT-XXXXX-XXXXX-XXXXX"]'),
    'the recovery-code field must show the code format'
  );
  await act(async () => {
    byText('Back to sign in')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  await waitFor(() => Boolean(byText('Sign in')), 'back to sign-in again');

  // 2. Create an account through the real context (signup → session → dashboard)
  const email = `ui_test_${Date.now()}@example.com`;
  let registered = false;
  let recoveryCode: string | undefined;
  await act(async () => {
    const res = await ctx!.registerAccount({
      email,
      username: `ui_test_${Date.now().toString().slice(-6)}`,
      displayName: 'UI Test Reader',
      password: 'UiTest#2026',
      goalType: 'minutes_day',
      goalTarget: 25,
      preferredGenres: ['literary_fiction'],
    });
    registered = res.ok;
    recoveryCode = res.recoveryCode;
    if (!res.ok) console.log('register failed:', res.error);
  });
  assert.equal(registered, true, 'create account must succeed');
  assert.match(
    recoveryCode ?? '',
    /^BLIT(-[0-9A-HJKMNP-TV-Z]{5}){3}$/,
    'creating an account must hand the reader a recovery code'
  );
  await waitFor(() => Boolean(ctx?.user), 'signed-in user');
  await waitFor(() => !byText('Sign in'), 'auth screen to unmount');

  // 2a. The code is shown once, above the app, and cannot be skipped silently
  await waitFor(
    () => (window.document.body.textContent || '').includes('Save your recovery code'),
    'recovery-code sheet'
  );
  assert.ok(
    (window.document.body.textContent || '').includes(recoveryCode!),
    'the sheet must show the real code'
  );
  const startReading = byText('Start reading');
  assert.ok(startReading && startReading.disabled, 'acknowledging the code is required');
  await act(async () => {
    const box = window.document.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
    assert.ok(box, 'acknowledgement checkbox must exist');
    box!.click();
    await new Promise((resolve) => setTimeout(resolve, 120));
  });
  await act(async () => {
    byText('Start reading')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 150));
  });
  await waitFor(
    () => !(window.document.body.textContent || '').includes('Save your recovery code'),
    'sheet to close'
  );

  // 2b. The social surface is a first-class destination with nested tabs
  await waitFor(() => Boolean(byText('Activity')) && Boolean(byText('Readers')), 'social tabs');
  await act(async () => {
    byText('Readers')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  assert.ok(
    window.document.querySelector('input[placeholder*="Find readers"]'),
    'Readers tab must expose the reader search'
  );
  await act(async () => {
    byText('Activity')!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 200));
  });

  // 3. Open Add Book — this used to crash with a React hook-order error
  await act(async () => {
    ctx!.setAddBookModalOpen(true);
  });
  await waitFor(
    () => Array.from(window.document.querySelectorAll('h2')).some((h) => h.textContent === 'Add Book'),
    'Add Book modal'
  );

  // 4. Search for a book and add it
  const searchInput = window.document.querySelector(
    'input[placeholder*="Search title"]'
  ) as HTMLInputElement | null;
  assert.ok(searchInput, 'search input must exist');

  const setValue = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value'
    )!.set!;
    setter.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  };

  await act(async () => {
    setValue(searchInput!, 'dune');
  });

  await waitFor(
    () =>
      Array.from(window.document.querySelectorAll('h3')).some((h) =>
        (h.textContent || '').toLowerCase().includes('dune')
      ),
    'search results'
  );

  const readButton = Array.from(window.document.querySelectorAll('button')).find(
    (b) => (b.textContent || '').trim() === 'Read'
  );
  assert.ok(readButton, 'a Read button must be offered for the result');

  await act(async () => {
    readButton!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 700));
  });

  await waitFor(() => (ctx?.books.length ?? 0) === 1, 'book to be saved to the library');
  assert.equal(ctx!.books[0].title.toLowerCase(), 'dune');

  // 4b. …and it reaches the durable server store, not just IndexedDB.
  let serverBooks: string[] = [];
  for (let attempt = 0; attempt < 40 && serverBooks.length === 0; attempt++) {
    const syncRes = await fetch('/api/sync');
    const syncBody = (await syncRes.json()) as {
      syncedSnapshot?: { books?: Record<string, { title?: string }> };
    };
    serverBooks = Object.values(syncBody.syncedSnapshot?.books ?? {}).map(
      (b) => (b.title ?? '').toLowerCase()
    );
    if (serverBooks.length === 0) await new Promise((resolve) => setTimeout(resolve, 150));
  }
  assert.deepEqual(serverBooks, ['dune'], 'the added book must be stored on the server');

  // 4c. …and the reader gets instant, non-blocking confirmation.
  await waitFor(
    () => (window.document.body.textContent || '').includes('added to your library'),
    'toast confirmation'
  );

  // 4d. Guest mode: a real shelf with no account, and nothing queued for upload.
  await act(async () => {
    await ctx!.signOutAccount();
  });
  await waitFor(
    () => (window.document.body.textContent || '').includes('Look around first'),
    'the guest door on the front page'
  );
  const guestDoor = byText('Look around first');
  assert.ok(guestDoor, 'the landing screen must offer reading without an account');
  await act(async () => {
    guestDoor!.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  });
  await waitFor(() => Boolean(ctx!.isGuest), 'guest mode to open');

  await waitFor(() => ctx!.user?.id === 'local-guest', 'the guest profile row to load');
  assert.deepEqual(ctx!.books, [], 'a guest starts with an empty shelf');

  await act(async () => {
    await ctx!.addBook({
      title: 'A Guest Book',
      author: 'Nobody',
      genre: ['poetry'],
      page_count: 96,
      difficulty_band: 2,
      medium_default: 'physical',
      status: 'reading',
    });
  });
  await waitFor(() => ctx!.books.length === 1, 'the guest book to land on the local shelf');
  assert.equal(ctx!.pendingSyncCount, 0, 'guest writes must never enter the sync queue');

  // 5. No React errors or unhandled warnings during the whole flow
  const fatal = consoleErrors.filter((line) =>
    /Rendered more hooks|Rendered fewer hooks|Invalid hook call|is not a function|Cannot read/.test(line)
  );
  assert.deepEqual(fatal, [], `unexpected runtime errors: ${fatal.join(' | ')}`);

  console.log(
    '✓ UI smoke test passed (auth, password/recovery reset paths, one-time recovery code, create account, Feed/Readers tabs, Add Book, fuzzy search, saved to server, guest shelf without an account).'
  );
  console.error = originalError;
  process.exit(0);
}

main().catch((err) => {
  console.error('✗ UI verification failed:', err);
  process.exit(1);
});
