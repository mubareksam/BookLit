/**
 * One palette, three clients.
 *
 * A design that only exists on the website is a website. The reader who opens
 * the Windows app or the Android APK is looking at the same desk, so the same
 * stock, the same ink and the same brass have to be in all three sources — and
 * nothing in a build should be able to drift them apart without failing.
 *
 * This script reads the three places the palette actually lives:
 *
 *   src/app/globals.css                       — CSS custom properties (web)
 *   native/android/.../ui/theme/Theme.kt      — PaperInk data class (Compose)
 *   native/windows/.../Theme.xaml             — SolidColorBrush (WinUI, day)
 *   native/windows/.../Services/ThemeSwitcher.cs — the night/sepia/e-ink columns
 *
 * and asserts they agree, token by token, in every stock. It also pins the one
 * brand rule a colour alone cannot express: brass means "verified", and in the
 * E-Ink stock brass collapses into ink, because a mono panel has no gold.
 *
 *   npx tsx scripts/verify-design.ts
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

const CSS = 'src/app/globals.css';
const ANDROID = 'native/android/app/src/main/java/com/booklit/reader/ui/theme/Theme.kt';
const WINDOWS_XAML = 'native/windows/Booklit.Windows/Theme.xaml';
const WINDOWS_SWITCHER = 'native/windows/Booklit.Windows/Services/ThemeSwitcher.cs';

const hex = (value: string) => value.trim().replace(/^#/, '').toUpperCase();
const css = read(CSS);

/**
 * The token names, as each client spells them. One row per colour the product
 * is allowed to have; a colour that is not on this list is a state signal
 * (`warn`, `danger`) or a binding (`--spine-*`) and is checked separately.
 */
const TOKENS: {
  token: string;
  web: string;
  android: string;
  windows: string;
}[] = [
  { token: 'paper', web: '--paper', android: 'paper', windows: 'PaperBrush' },
  { token: 'surface', web: '--surface', android: 'surface', windows: 'SurfaceBrush' },
  { token: 'surface-alt', web: '--surface-2', android: 'surfaceAlt', windows: 'SurfaceAltBrush' },
  { token: 'line', web: '--line', android: 'line', windows: 'LineBrush' },
  { token: 'line-strong', web: '--line-strong', android: 'lineStrong', windows: 'LineStrongBrush' },
  { token: 'ink', web: '--ink', android: 'ink', windows: 'InkBrush' },
  { token: 'ink-soft', web: '--ink-soft', android: 'inkSoft', windows: 'InkSoftBrush' },
  { token: 'ink-mute', web: '--ink-mute', android: 'inkMute', windows: 'InkMuteBrush' },
  { token: 'accent', web: '--accent', android: 'accent', windows: 'AccentBrush' },
  { token: 'accent-deep', web: '--accent-deep', android: 'accentDeep', windows: 'AccentDeepBrush' },
  { token: 'accent-soft', web: '--accent-soft', android: 'accentSoft', windows: 'AccentSoftBrush' },
  { token: 'on-accent', web: '--on-accent', android: 'onAccent', windows: 'OnAccentBrush' },
  { token: 'brass', web: '--brass', android: 'brass', windows: 'BrassBrush' },
  { token: 'brass-soft', web: '--brass-soft', android: 'brassSoft', windows: 'BrassSoftBrush' },
  { token: 'warn', web: '--warn', android: 'warn', windows: 'WarnBrush' },
  { token: 'danger', web: '--danger', android: 'danger', windows: 'DangerBrush' },
];

/** The web keeps its four stocks as CSS rules: `:root`, `.dark`, `.sepia`, `.eink`. */
function webStock(selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `globals.css is missing the ${selector} block`);
  const end = css.indexOf('}', start);
  const block = css.slice(start, end);
  const tokens = new Map<string, string>();
  for (const match of block.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})/g)) {
    tokens.set(match[1], hex(match[2]));
  }
  return tokens;
}

/** One `val X = PaperInk(...)` block, as field → hex. */
function androidStock(name: string): Map<string, string> {
  const source = read(ANDROID);
  const start = source.indexOf(`val ${name} = PaperInk(`);
  assert.ok(start >= 0, `Theme.kt is missing ${name}`);
  const end = source.indexOf('\n)', start);
  const block = source.slice(start, end);
  const fields = new Map<string, string>();
  for (const match of block.matchAll(/(\w+)\s*=\s*Color\(0xFF([0-9A-Fa-f]{6})\)/g)) {
    fields.set(match[1], hex(match[2]));
  }
  return fields;
}

/** The day brushes in Theme.xaml. */
function windowsDay(): Map<string, string> {
  const source = read(WINDOWS_XAML);
  const brushes = new Map<string, string>();
  for (const match of source.matchAll(/SolidColorBrush x:Key="(\w+)" Color="#([0-9A-Fa-f]{6})"/g)) {
    brushes.set(match[1], hex(match[2]));
  }
  return brushes;
}

/**
 * The ThemeSwitcher table: `["Key"] = (Hex(day), Hex(night), Hex(sepia), Hex(eink))`.
 * Returns one map per stock, in the order the tuple is written.
 */
function windowsStocks(): Map<string, string>[] {
  const source = read(WINDOWS_SWITCHER);
  const stocks = [0, 1, 2, 3].map(() => new Map<string, string>());
  for (const match of source.matchAll(
    /\["(\w+)"\]\s*=\s*\(Hex\(0x([0-9A-Fa-f]{6})\),\s*Hex\(0x([0-9A-Fa-f]{6})\),\s*Hex\(0x([0-9A-Fa-f]{6})\),\s*Hex\(0x([0-9A-Fa-f]{6})\)\)/g
  )) {
    const key = match[1];
    stocks[0].set(key, hex(match[2]));
    stocks[1].set(key, hex(match[3]));
    stocks[2].set(key, hex(match[4]));
    stocks[3].set(key, hex(match[5]));
  }
  return stocks;
}

const web = {
  light: webStock(':root'),
  dark: webStock('.dark'),
  sepia: webStock('.sepia'),
  eink: webStock('.eink'),
};
const android = {
  light: androidStock('LightPaper'),
  dark: androidStock('DarkPaper'),
  sepia: androidStock('SepiaPaper'),
  eink: androidStock('EinkPaper'),
};
const [winLight, winDark, winSepia, winEink] = windowsStocks();
const windows = { light: winLight, dark: winDark, sepia: winSepia, eink: winEink };

/** Half of a hex is a typo, not a shade. */
function assertEveryTokenPresent(stock: 'light' | 'dark' | 'sepia' | 'eink') {
  for (const { token, web: webKey, android: androidKey, windows: windowsKey } of TOKENS) {
    assert.ok(web[stock].get(webKey), `globals.css ${stock} is missing ${webKey}`);
    assert.ok(android[stock].get(androidKey), `Theme.kt ${stock} is missing ${androidKey}`);
    assert.ok(windows[stock].get(windowsKey), `ThemeSwitcher ${stock} is missing ${windowsKey}`);
    assert.ok(token.length > 0);
  }
}

for (const stock of ['light', 'dark', 'sepia', 'eink'] as const) {
  assertEveryTokenPresent(stock);
  for (const { token, web: webKey, android: androidKey, windows: windowsKey } of TOKENS) {
    const webValue = web[stock].get(webKey)!;
    const androidValue = android[stock].get(androidKey)!;
    const windowsValue = windows[stock].get(windowsKey)!;
    assert.equal(
      androidValue,
      webValue,
      `Android ${stock} ${token} is #${androidValue}; the web says #${webValue}`
    );
    assert.equal(
      windowsValue,
      webValue,
      `Windows ${stock} ${token} is #${windowsValue}; the web says #${webValue}`
    );
  }
}

// The day stock in Theme.xaml and the day column of the switcher are the same
// stock written twice — the XAML for first paint, the table for every change
// after it. They must not disagree.
for (const { token, windows: windowsKey } of TOKENS) {
  assert.equal(
    winLight.get(windowsKey),
    windowsDay().get(windowsKey),
    `Theme.xaml and ThemeSwitcher disagree on ${token} in the day stock`
  );
}

// ---- Brass is a promise, not a decoration ----------------------------------

const stamp = css.slice(css.indexOf('.stamp {'), css.indexOf('}', css.indexOf('.stamp {')));
assert.match(stamp, /var\(--brass\)/, 'the web stamp must be brass: that is what verified looks like');
assert.match(
  read('native/android/app/src/main/java/com/booklit/reader/ui/components/Paper.kt'),
  /fun HonestyStamp[\s\S]{0,600}colors\.brass/,
  'the Android honesty stamp must be brass too'
);
assert.match(
  read(WINDOWS_XAML),
  /x:Key="BrassStamp"[\s\S]{0,400}BrassBrush/,
  'Windows needs the same brass stamp, not a second idea of "verified"'
);

// A mono e-ink panel has no gold, so brass collapses into ink in every client.
for (const [client, value, ink] of [
  ['web', web.eink.get('--brass'), web.eink.get('--ink')],
  ['Android', android.eink.get('brass'), android.eink.get('ink')],
  ['Windows', windows.eink.get('BrassBrush'), windows.eink.get('InkBrush')],
] as const) {
  assert.equal(value, ink, `${client} must print brass as ink on e-ink`);
}

// ---- The stock itself is defined four times, everywhere ---------------------

// Each client must offer exactly the same four ways to look at paper.
for (const mode of ['light', 'dark', 'sepia', 'eink']) {
  assert.ok(android[mode as keyof typeof android].size >= TOKENS.length, `Android lost the ${mode} stock`);
  assert.ok(windows[mode as keyof typeof windows].size >= TOKENS.length, `Windows lost the ${mode} stock`);
}
const themeSource = read('src/lib/theme.ts');
for (const id of ["id: 'light'", "id: 'dark'", "id: 'sepia'", "id: 'eink'"]) {
  assert.ok(themeSource.includes(id), `the web theme picker lost ${id}`);
}

// ---- The masthead is one device, printed three times ------------------------
// Edition line, the page you are on, two rules a hairline apart. If a client
// drops it, that client silently becomes a different edition of the app.

assert.match(
  read('src/components/BooklitShell.tsx'),
  /eyebrow-brass">Booklit · Folio/,
  'the web lost its running head'
);
const androidShell = read('native/android/app/src/main/java/com/booklit/reader/ui/NativeShell.kt');
assert.match(androidShell, /Fun\s+FolioMasthead|private fun FolioMasthead/, 'Android lost the masthead composable');
assert.match(androidShell, /BOOKLIT · FOLIO/, 'Android lost the edition line');
assert.match(
  androidShell,
  /FolioMasthead\(destination = destination\)/,
  'Android must actually put the masthead on screen'
);
const windowsShell = read('native/windows/Booklit.Windows/MainWindow.xaml');
assert.match(windowsShell, /BOOKLIT · FOLIO/, 'Windows lost the edition line');
assert.match(windowsShell, /x:Name="PageHeading"/, 'Windows lost the page heading');
assert.match(
  read('native/windows/Booklit.Windows/MainWindow.xaml.cs'),
  /PageHeading\.Text = page switch/,
  'the Windows heading must follow the page, not sit on "Today" forever'
);

console.log('✓ Folio design tokens verified (one palette, four stocks, three clients, brass = verified).');
