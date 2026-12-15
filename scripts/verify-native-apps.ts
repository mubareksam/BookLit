/**
 * Native client invariants.
 *
 * These cannot compile Kotlin or C# here (no JDK/Android SDK/dotnet in this
 * environment — CI does that), but they can catch the failures that actually
 * break a native client: a WebView creeping back in, a hardcoded localhost
 * address, a palette that has drifted, an endpoint that no longer exists on the
 * server, or a build workflow that stopped producing an artifact.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const read = (relative: string) => fs.readFileSync(path.join(root, relative), 'utf8');
const exists = (relative: string) => fs.existsSync(path.join(root, relative));
const walk = (relative: string): string[] => {
  const absolute = path.join(root, relative);
  if (!fs.existsSync(absolute)) return [];
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const child = path.join(relative, entry.name);
    return entry.isDirectory() ? walk(child) : [child];
  });
};

// ---- Android ---------------------------------------------------------------

const androidFiles = walk('native/android');
assert.ok(androidFiles.length > 10, 'the Android project must exist');

const kotlin = androidFiles.filter((file) => file.endsWith('.kt')).map(read).join('\n');
assert.ok(kotlin.includes('androidx.compose'), 'the Android UI must be Jetpack Compose');
assert.ok(
  !/WebView|android\.webkit/.test(kotlin),
  'the Android app must not fall back to a WebView'
);
assert.ok(
  kotlin.includes('Authorization') && kotlin.includes('Bearer'),
  'the Android client must authenticate with a bearer token'
);
assert.ok(
  !/http:\/\/localhost|http:\/\/127\.0\.0\.1/.test(kotlin),
  'no loopback server addresses may ship in the Android sources'
);
assert.ok(
  kotlin.includes('BLIT-XXXXX-XXXXX-XXXXX'),
  'the recovery-code path must be reachable from the sign-in screen'
);
assert.ok(
  kotlin.includes('verified') && kotlin.includes('scoreSession'),
  'native sessions must carry the verdict the server returned, not a self-awarded one'
);
assert.match(kotlin, /verification_tier/, 'sessions must carry a verification tier');

// The wrappers are gone for good: every native target is a real toolkit app, and
// nothing may quietly reintroduce an embedded browser shell.
for (const wrapper of [
  'electron',
  'capacitor.config.ts',
  'electron-builder.yml',
  'native-web',
  'android/app/src/main',
  '.github/workflows/native-builds.yml',
]) {
  assert.ok(
    !exists(wrapper),
    `the ${wrapper} wrapper must stay deleted — native clients replace it`
  );
}
assert.ok(
  !read('package.json').includes('capacitor') && !read('package.json').includes('electron'),
  'no wrapper dependency may come back into package.json'
);

// Craft: real faces and real textures, not system fallbacks on flat colour.
for (const font of [
  'fraunces_display',
  'fraunces_regular',
  'fraunces_semibold',
  'fraunces_italic',
  'instrument_regular',
  'instrument_semibold',
  'caveat_regular',
]) {
  assert.ok(
    exists(`native/android/app/src/main/res/font/${font}.ttf`),
    `Android must ship ${font} (run scripts/build-fonts.py)`
  );
  assert.ok(
    exists(`native/windows/Booklit.Windows/Assets/Fonts/${font}.ttf`),
    `Windows must ship ${font} (run scripts/build-fonts.py)`
  );
}
const themeKt = read('native/android/app/src/main/java/com/booklit/reader/ui/theme/Theme.kt');
assert.ok(themeKt.includes('R.font.fraunces_display'), 'the Android theme must bind the real display face');
assert.ok(
  !themeKt.includes('FontFamily.Serif') && !themeKt.includes('FontFamily.SansSerif'),
  'the platform serif and sans stand-ins must be gone'
);
assert.ok(
  exists('native/android/app/src/main/res/drawable-nodpi/paper_grain.png') &&
    exists('native/android/app/src/main/res/drawable-nodpi/paper_fibre.png'),
  'Android must carry the paper textures (run scripts/build-textures.py)'
);
assert.ok(
  exists('native/windows/Booklit.Windows/Assets/Textures/paper_surface.png'),
  'Windows must carry the composited paper surface'
);
const windowsTheme = read('native/windows/Booklit.Windows/Theme.xaml');
assert.ok(
  windowsTheme.includes('ms-appx:///Assets/Fonts/fraunces_display.ttf'),
  'WinUI must load the bundled display face'
);
assert.ok(
  windowsTheme.includes('PaperTexture'),
  'the Windows shell must paint the paper surface'
);

// Reachability: a build pointed at a dead host must say so and offer the fix.
const androidApi = read('native/android/app/src/main/java/com/booklit/reader/data/ApiClient.kt');
assert.ok(androidApi.includes('UNREACHABLE') && androidApi.includes('fun probe('), 'Android must probe the server and name the failure');
const viewModelKt = read('native/android/app/src/main/java/com/booklit/reader/BooklitViewModel.kt');
assert.ok(
  viewModelKt.includes('probeServer') && viewModelKt.includes('saveServerUrl'),
  'the reader must be able to change and test the server from inside the app'
);
const windowsApi = read('native/windows/Booklit.Windows/Services/ApiClient.cs');
assert.ok(windowsApi.includes('ProbeAsync') && windowsApi.includes("Can't reach"), 'Windows must probe the server and name the failure');
assert.ok(
  read('native/windows/Booklit.Windows/MainWindow.xaml').includes('OfflineBanner'),
  'the Windows shell must show the no-answer banner'
);

// Browsing without an account: the apps open onto the shelf, and the sign-in door
// sits inside them. A startup gate is what we are specifically avoiding.
const shellKt = read('native/android/app/src/main/java/com/booklit/reader/ui/NativeShell.kt');
assert.ok(
  shellKt.includes('state.guest && state.authOpen'),
  'the Android shell must stay usable without a session'
);
assert.ok(
  shellKt.includes('needsAccount'),
  'Android actions that write must ask for an account instead of failing'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/BooklitViewModel.kt').includes('fun openAuth'),
  'the Android app needs a sign-in entry point reachable at any time'
);

const mainWindow = read('native/windows/Booklit.Windows/MainWindow.xaml.cs');
const windowCtor = mainWindow.slice(
  mainWindow.indexOf('public MainWindow()'),
  mainWindow.indexOf('public async Task CheckServerAsync')
);
assert.ok(
  windowCtor.includes('ShowApp();') && !windowCtor.includes('ShowAuth();'),
  'the Windows window must open onto the app, not a login wall'
);
assert.ok(
  mainWindow.includes('Account_Click'),
  'Windows needs a sign-in button inside the running app'
);
for (const page of ['TodayPage', 'LibraryPage', 'FeedPage', 'ProfilePage']) {
  assert.ok(
    read(`native/windows/Booklit.Windows/Pages/${page}.xaml.cs`).includes('IsSignedIn'),
    `${page} must handle a reader who has not signed in`
  );
}

// A release people can actually download: an Android APK, a Windows setup.exe and
// a portable zip, published from a v* tag.
const ci = read('.github/workflows/native-apps.yml');
assert.ok(
  ci.includes('booklit-windows-setup') && exists('native/windows/installer/booklit.iss'),
  'a Windows installer must be built from an Inno Setup script'
);
assert.match(
  read('native/windows/installer/booklit.iss'),
  /DefaultDirName=\{localappdata\}/,
  'the installer must be per-user so it never needs admin rights'
);
assert.ok(
  ci.includes('gh release create') && ci.includes('Booklit-Android.apk'),
  'tagging must publish download assets on a GitHub release'
);
assert.ok(exists('.github/release-notes.md'), 'the release needs notes a reader can follow');

const androidManifest = read('native/android/app/src/main/AndroidManifest.xml');
assert.match(androidManifest, /android\.permission\.INTERNET/);
assert.match(androidManifest, /android\.permission\.CAMERA/, 'live page scans need the camera permission');
assert.match(
  androidManifest,
  /androidx\.core\.content\.FileProvider/,
  'a scan needs a private, app-owned file the system camera can write to'
);
assert.match(
  read('native/android/app/src/main/java/com/booklit/reader/ui/components/ScanCapture.kt'),
  /deleteScan\(uri\)/,
  'the captured frame must be deleted once it has been read'
);
assert.match(
  read('native/android/app/src/main/java/com/booklit/reader/data/PageScanner.kt'),
  /spineCurvature/,
  'the phone must measure page geometry, not only read text'
);
assert.match(
  read('native/android/app/src/main/java/com/booklit/reader/data/BooklitRepository.kt'),
  /put\("startScan"/,
  'scan evidence has to reach the shared scoring route'
);
assert.match(
  read('native/android/app/src/main/java/com/booklit/reader/data/ApiClient.kt'),
  /scan-challenge/,
  'the phone has to be able to answer a possession challenge'
);

// --- The habit engine has to be the same engine on both sides ----------------
// The Journey levels are a promise: the phone and the browser must not hand out
// different titles for the same reading. Read both files and compare the numbers.
const journeyTs = read('src/lib/domain/journey.ts');
const journeyKt = read('native/android/app/src/main/java/com/booklit/reader/data/Journey.kt');
const tsLevels = [...journeyTs.matchAll(/label: '([^']+)',\s*\n\s*points: (\d+),/g)].map(
  (m) => `${m[1]}=${m[2]}`
);
const ktLevels = [...journeyKt.matchAll(/Level\("[a-z_]+", "([^"]+)", (\d+),/g)].map(
  (m) => `${m[1]}=${m[2]}`
);
assert.ok(tsLevels.length === 6, 'the Journey has six titles');
assert.deepEqual(ktLevels, tsLevels, 'the phone must hold the same six titles at the same points');
// The desktop carries the same engine now, so three clients are compared and the
// desk's six titles have to be the same six titles.
const journeyCs = read('native/windows/Booklit.Windows/Services/Journey.cs');
const csLevels = [...journeyCs.matchAll(/new Level\("[a-z_]+", "([^"]+)", (\d+),/g)].map(
  (m) => `${m[1]}=${m[2]}`
);
assert.deepEqual(csLevels, tsLevels, 'the desktop must hold the same six titles at the same points');
for (const constant of ['SESSION_POINT', 'FINISHED_BOOK_POINT', 'SHELF_CAPACITY', 'SHELF_ROWS']) {
  const ts = new RegExp(`const ${constant} = (\\d+)`).exec(journeyTs);
  const kt = new RegExp(`const val ${constant} = (\\d+)`).exec(journeyKt);
  const cs = new RegExp(`public const int ${constant} = (\\d+);`).exec(journeyCs);
  assert.ok(ts && kt && cs, `${constant} must exist in journey.ts, Journey.kt and Journey.cs`);
  assert.equal(kt?.[1], ts?.[1], `${constant} must match between journey.ts and Journey.kt`);
  assert.equal(cs?.[1], ts?.[1], `${constant} must match between journey.ts and Journey.cs`);
}
assert.ok(
  read('native/windows/Booklit.Windows/Pages/TodayPage.xaml.cs').includes('Journey.ForReader') &&
    read('native/windows/Booklit.Windows/Pages/TodayPage.xaml.cs').includes('Journey.ShelfFor'),
  'the desktop must draw the Journey and the streak shelf, not only a streak count'
);
assert.match(
  read('native/windows/Booklit.Windows/Services/ApiClient.cs'),
  /scan-challenge/,
  'the desktop app has to be able to answer a possession challenge'
);
assert.match(
  read('native/windows/Booklit.Windows/Services/PageScanner.cs'),
  /SpineCurvature/,
  'the desktop app must measure page geometry, not only read text'
);
assert.match(androidManifest, /usesCleartextTraffic="false"/, 'release builds must refuse cleartext HTTP');
assert.match(
  read('native/android/app/src/main/res/xml/backup_rules.xml'),
  /booklit_session/,
  'the session file must be excluded from cloud backups'
);
assert.ok(
  exists('native/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml'),
  'adaptive launcher icon required'
);
assert.ok(
  read('native/android/app/src/main/res/values/colors.xml').includes('#F3EFE6'),
  'Android must use the paper palette'
);
assert.ok(
  read('native/android/app/src/main/res/values-night/colors.xml').includes('#0F1216'),
  'Android must use the dark-paper palette at night'
);

// ---- Windows ---------------------------------------------------------------

const windowsFiles = walk('native/windows');
assert.ok(windowsFiles.length > 10, 'the Windows project must exist');

const cs = windowsFiles.filter((file) => file.endsWith('.cs')).map(read).join('\n');
const xaml = windowsFiles.filter((file) => file.endsWith('.xaml')).map(read).join('\n');

assert.ok(cs.includes('Microsoft.UI.Xaml') || xaml.includes('microsoft'), 'WinUI 3 required');
assert.ok(!/WebView2|WebView/.test(cs + xaml), 'the Windows app must not embed a WebView');
assert.ok(
  cs.includes('ProtectedData.Unprotect') && cs.includes('DataProtectionScope.CurrentUser'),
  'the Windows session token must be protected with DPAPI'
);
assert.ok(cs.includes('Authorization') && cs.includes('Bearer'), 'Windows must use the bearer token too');
assert.ok(
  !/http:\/\/localhost|http:\/\/127\.0\.0\.1/.test(cs),
  'no loopback server addresses may ship in the Windows sources'
);

const csproj = read('native/windows/Booklit.Windows/Booklit.Windows.csproj');
assert.match(csproj, /<UseWinUI>true<\/UseWinUI>/);
assert.match(csproj, /WindowsAppSDKSelfContained>true/, 'the app must run without a separate runtime install');
assert.match(csproj, /<OutputType>WinExe<\/OutputType>/);
assert.ok(exists('native/windows/Booklit.Windows/Assets/Booklit.ico'), 'Windows needs a real icon');
assert.ok(exists('native/windows/Booklit.Windows/Assets/Square150x150Logo.png'));
assert.ok(xaml.includes('#FBF7EF') || xaml.includes('PaperBrush'), 'Windows must use the paper palette');

// ---- Both clients talk to routes that exist --------------------------------

const routes = new Set<string>();
for (const file of walk('src/app/api')) {
  if (!file.endsWith('route.ts')) continue;
  const route = '/' + file.replace(/^src\/app\//, '').replace(/\/route\.ts$/, '');
  routes.add(route);
}

const called = new Set<string>();
for (const source of [kotlin, cs]) {
  for (const match of source.matchAll(/["'`](\/api\/[a-z0-9\-/]+)/g)) {
    called.add(match[1]);
  }
}

assert.ok(called.size >= 6, 'native clients should call the shared API, not a second backend');
for (const endpoint of called) {
  assert.ok(
    routes.has(endpoint),
    `native client calls ${endpoint}, which no route implements (known: ${[...routes].join(', ')})`
  );
}
assert.ok(called.has('/api/auth/token'), 'native sign-in must use the token route');
assert.ok(called.has('/api/sync'), 'native reads and writes must go through the sync queue');

// The token route must accept a bearer on every authenticated call.
const auth = read('src/lib/server/auth.ts');
assert.match(auth, /authorization/i, 'the server must read bearer tokens');
assert.match(auth, /Bearer/i);

// ---- iOS is served by the web app -----------------------------------------

const manifest = JSON.parse(read('public/manifest.webmanifest')) as {
  background_color: string;
  theme_color: string;
  icons: { src: string; purpose?: string }[];
};
assert.equal(manifest.background_color, '#FBF7EF', 'PWA splash must be paper');
assert.equal(manifest.theme_color, '#2F6B57', 'PWA theme must be spruce');
assert.ok(
  manifest.icons.some((icon) => icon.purpose === 'maskable'),
  'Android and iOS home-screen icons need a maskable variant'
);
assert.ok(exists('public/icons/apple-touch-icon.png'), 'iOS home screen needs a 180px icon');
assert.ok(
  fs.readdirSync(path.join(root, 'public/splash')).some((file) => file.endsWith('.png')),
  'iOS launch images must be generated'
);

const layout = read('src/app/layout.tsx');
for (const needle of ['apple-mobile-web-app-capable', 'appleWebApp', 'viewportFit']) {
  assert.ok(layout.includes(needle), `layout must carry ${needle} for iOS`);
}
assert.ok(read('src/components/IosSplashLinks.tsx').includes('apple-touch-startup-image'));

const css = read('src/app/globals.css');
assert.ok(css.includes('100dvh'), 'iOS viewport height must use dvh');
assert.ok(css.includes('-webkit-touch-callout'), 'iOS long-press callout must be disabled');
assert.ok(css.includes('-webkit-text-size-adjust'), 'iOS text autosizing must be pinned');

// ---- CI builds both --------------------------------------------------------

const workflow = read('.github/workflows/native-apps.yml');
assert.match(workflow, /assembleDebug/, 'CI must build the APK');
assert.match(workflow, /dotnet publish/, 'CI must publish the Windows app');
assert.match(workflow, /upload-artifact/, 'CI must hand back installable artifacts');


// ---- Paper texture: blurred material, never per-pixel static ---------------

const textureScript = read('scripts/build-textures.py');
assert.ok(
  /def blur\(/.test(textureScript) && textureScript.includes('buf.blur('),
  'texture generator must blur its buffers so grain reads as tooth, not static'
);
assert.ok(
  textureScript.includes('WARM') && textureScript.includes('max_alpha=18'),
  'texture generator must bake a low, warm alpha instead of full-strength noise'
);
assert.ok(
  !css.includes('feTurbulence'),
  'the web must not fall back to SVG fractal noise: it is the static the redesign removed'
);
assert.ok(css.includes("/textures/paper_grain.png"), 'web grain must come from the built tile');
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/ui/components/Paper.kt').includes(
    'amount * 16f'
  ),
  'Android grain alpha must match the rebuilt tile'
);

// ---- Guest mode and the account door --------------------------------------

const guest = read('src/lib/guest.ts');
assert.ok(guest.includes('GUEST_USER_ID'), 'a guest identity must exist for local shelves');
const context = read('src/context/BooklitContext.tsx');
for (const needle of ['enterGuestMode', 'claimLocalShelf', 'queueForSync', 'isGuestUserId']) {
  assert.ok(context.includes(needle), `guest mode must implement ${needle}`);
}
assert.ok(
  context.includes('isGuestUserId(activeUserId)'),
  'guest writes must never reach the sync queue'
);
const shell = read('src/components/BooklitShell.tsx');
assert.ok(shell.includes('GuestGate'), 'account-only screens must show a gate, not a blank page');
const gate = read('src/components/GuestGate.tsx');
for (const scope of ["'social'", "'challenges'", "'live_watch'", "'search'"]) {
  assert.ok(gate.includes(scope), `guest gate must explain ${scope}`);
}

// ---- Discovery API --------------------------------------------------------

const discovery = read('src/lib/domain/discovery.ts');
for (const needle of ['buildTaste', 'rankReaderMatches', 'rankBookMatches', 'feedWeight']) {
  assert.ok(discovery.includes(`export function ${needle}`), `discovery must export ${needle}`);
}
assert.ok(
  read('src/app/api/discover/route.ts').includes('rankReaderMatches'),
  '/api/discover must serve matched readers'
);
assert.ok(
  read('src/app/api/social/route.ts').includes('feedWeight'),
  'the feed must be ordered by affinity, not insertion order'
);

// ---- Honest sessions on every client --------------------------------------

// v1.3: a native "log session" button that writes its own trust score is the
// exact dishonesty this product exists to prevent. Both native clients must go
// through the same scoring endpoint, and neither may invent a number.
const repository = read(
  'native/android/app/src/main/java/com/booklit/reader/data/BooklitRepository.kt'
);
assert.ok(
  repository.includes('api.scoreSession'),
  'the Android repository must ask the server to score a session'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/data/ApiClient.kt').includes(
    '/api/sessions/score'
  ),
  'the Android API client must call the shared scoring endpoint'
);
assert.ok(
  !/trustScore\s*=\s*740/.test(repository + kotlin),
  'no native client may hardcode a trust score'
);
for (const needle of ['monotonicSeconds', 'startLine', 'endLine']) {
  assert.ok(repository.includes(needle), `Android evidence must include ${needle}`);
}
assert.ok(
  !/verified\s*=\s*false,\s*\n\s*live_camera_verified/.test(kotlin),
  'the Android client must not fabricate an unverified session row of its own'
);

assert.ok(
  windowsApi.includes('/api/sessions/score'),
  'the Windows client must submit sessions to the same scoring endpoint'
);
assert.ok(
  !windowsApi.includes('LogSessionAsync'),
  'the Windows client must not keep its self-scored log path'
);
assert.ok(
  read('native/windows/Booklit.Windows/Pages/SessionDialog.cs').includes('ScoreSessionAsync'),
  'the Windows session flow must ask the server to score it'
);
assert.ok(
  read('native/windows/Booklit.Windows/Services/SessionRunner.cs').includes('Stopwatch'),
  'the Windows session must be timed, not typed in'
);

// ---- Greeting parity -------------------------------------------------------

// The app used to greet every Android reader with "Morning" because it derived
// the hour from the start of the day. The hour must come from now.
const today = read('native/android/app/src/main/java/com/booklit/reader/ui/screens/TodayScreen.kt');
assert.ok(
  /LocalTime\.now\(\)\.hour/.test(today),
  'the Android greeting must use the current hour, not midnight'
);
assert.ok(
  !today.includes('atStartOfDay().hour'),
  'the Android greeting must not derive the hour from midnight'
);
assert.ok(
  read('native/windows/Booklit.Windows/Pages/TodayPage.xaml.cs').includes('Salutation(now.Hour)'),
  'the Windows greeting must use the current hour'
);

// ---- Notes, dark mode and the shared desk ---------------------------------

const notes = read('native/android/app/src/main/java/com/booklit/reader/ui/screens/NotesScreen.kt');
for (const needle of ['"sticky"', '"note"']) {
  assert.ok(notes.includes(needle), `Android notes must support the ${needle} kind`);
}
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/data/BooklitRepository.kt').includes(
    "entity:\"note\"".replace(/"/g, '"')
  ) || repository.includes('"note"'),
  'Android notes must sync as note entities'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/data/SessionStore.kt').includes('KEY_NOTES'),
  'Android notes must survive a restart'
);

assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/ui/theme/Theme.kt').includes(
    'fun BooklitTheme(mode: String'
  ),
  'Android must choose its stock by the reader preference, not a boolean'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/MainActivity.kt').includes('state.appearance'),
  'the Android appearance preference must drive the theme'
);
assert.ok(
  read('native/windows/Booklit.Windows/Services/ThemeSwitcher.cs').includes('SolidColorBrush'),
  'the Windows client must be able to change stock at runtime'
);

// The four stocks are the identity: if one client drops eye-care or e-ink, the
// same reader gets a different app on a different device.
const androidTheme = read('native/android/app/src/main/java/com/booklit/reader/ui/theme/Theme.kt');
for (const palette of ['SepiaPaper', 'EinkPaper']) {
  assert.ok(androidTheme.includes(palette), `Android must ship the ${palette} stock`);
}
const windowsSwitcher = read('native/windows/Booklit.Windows/Services/ThemeSwitcher.cs');
for (const stock of ['Sepia', 'Eink', '0xF1E3C8', '0xF4F4F1']) {
  assert.ok(windowsSwitcher.includes(stock), `Windows must ship the ${stock} stock`);
}
assert.ok(
  read('native/windows/Booklit.Windows/MainWindow.xaml').includes('Tag="sepia"'),
  'the Windows rail must offer eye-care'
);
assert.ok(
  read('native/windows/Booklit.Windows/MainWindow.xaml').includes('Tag="eink"'),
  'the Windows rail must offer e-ink'
);
const webTheme = read('src/lib/theme.ts');
for (const mode of ["'sepia'", "'eink'"]) {
  assert.ok(webTheme.includes(mode), `the web client must ship the ${mode} stock`);
}

// ---- One default server ----------------------------------------------------

for (const file of [
  'native/android/app/build.gradle.kts',
  'native/windows/Booklit.Windows/Services/ApiClient.cs',
  '.github/workflows/native-apps.yml',
]) {
  assert.ok(
    read(file).includes('booklit-ozp0.onrender.com'),
    `${file} must default to the live BookLit server`
  );
}

// ---- The E-Reader Seal, on every client ------------------------------------
//
// An e-book session is proved by pages turned, not by pressing Start. Every
// client must collect the same four things and send them to the same judge, and
// none of them may still offer a "still reading?" tap that measures nothing.

const androidSessionFlow = read(
  'native/android/app/src/main/java/com/booklit/reader/ui/screens/SessionFlow.kt'
);
const androidViewModel = read('native/android/app/src/main/java/com/booklit/reader/BooklitViewModel.kt');
const androidRepo = read('native/android/app/src/main/java/com/booklit/reader/data/BooklitRepository.kt');
const windowsRunner = read('native/windows/Booklit.Windows/Services/SessionRunner.cs');
const windowsDialog = read('native/windows/Booklit.Windows/Pages/SessionDialog.cs');

for (const [name, source] of [
  ['Android view model', androidViewModel],
  ['Windows session runner', windowsRunner],
] as const) {
  for (const signal of ['foregroundseconds', 'pageturns', 'anchors', 'probes']) {
    assert.ok(
      source.toLowerCase().includes(signal),
      `${name} must collect the seal's ${signal}`
    );
  }
}
assert.ok(
  androidRepo.includes('ereader') && androidRepo.includes('medium'),
  'the Android repository must forward the medium and the seal payload'
);
assert.ok(
  windowsDialog.includes('foregroundSeconds') && windowsDialog.includes('pageTurns'),
  'the Windows dialog must send the seal payload it collected'
);

assert.ok(
  androidSessionFlow.includes('Turned the page') && androidSessionFlow.includes('onTurnPage'),
  'the Android session sheet must seal a reading by turning pages'
);
assert.ok(
  androidViewModel.includes('fun turnPage') && androidViewModel.includes('fun saveAnchor'),
  'the Android view model must record turns and recall anchors'
);
assert.ok(
  androidViewModel.includes('LifecycleEventEffect') || androidSessionFlow.includes('LifecycleEventEffect'),
  'Android must count foreground time from the real lifecycle, not a guess'
);
assert.ok(
  androidSessionFlow.includes('setAppForeground') || androidSessionFlow.includes('onForeground'),
  'the Android sheet must report foreground state to the seal'
);
assert.ok(
  windowsRunner.includes('TurnPage') && windowsRunner.includes('NoteForeground'),
  'Windows must turn pages and track window focus for the seal'
);
assert.ok(
  windowsDialog.includes('EreaderPayload') && windowsApi.includes('["medium"] = medium'),
  'Windows must send the medium and the seal payload to the server'
);
assert.ok(
  windowsRunner.includes('CreditedMinutes') && windowsDialog.includes('CreditedMinutes'),
  'Windows must show credited reading time, not the wall clock'
);

// The fake flow is gone everywhere. A presence tap that credits an absent reader
// is exactly what this round removed.
const webRunner = read('src/components/SessionRunnerModal.tsx');
for (const [name, source] of [
  ['web', webRunner],
  ['Android', androidSessionFlow],
  ['Windows', windowsDialog],
] as const) {
  assert.ok(
    !source.includes('Still reading? Tap to confirm'),
    `${name} must not ask for a presence tap that proves nothing`
  );
}
assert.ok(
  webRunner.includes('evaluateEreaderSeal') === false,
  'the seal is evaluated in the session store, not inside the component'
);
assert.ok(
  read('src/context/BooklitContext.tsx').includes('evaluateEreaderSeal'),
  'the web session store must seal e-book sessions with the shared rules'
);
assert.ok(
  read('src/app/api/sessions/score/route.ts').includes('evaluateEreaderSeal'),
  'the server must seal native e-book sessions itself rather than trusting the client'
);

// ---- Books are created by the server, not by the client --------------------
//
// A client that invents a book id can shelve the same book twice, once per
// device, and a client that pushes a whole record overwrites fields it never
// saw. `/api/books` is the one writer.

assert.ok(
  fs.existsSync(path.join(root, 'src/app/api/books/route.ts')),
  '/api/books must exist: one server-side writer for books, status and progress'
);
const booksRoute = read('src/app/api/books/route.ts');
for (const action of ["'add'", "'update'", "'remove'"]) {
  assert.ok(booksRoute.includes(action), `/api/books must handle ${action}`);
}
assert.ok(
  booksRoute.includes('crypto.randomUUID()'),
  'the server, not the phone, must decide a new book id'
);
assert.ok(
  !androidRepo.includes('book-${UUID.randomUUID()}'),
  'Android must not invent book ids any more'
);
assert.ok(
  androidRepo.includes('api.book(') && androidRepo.includes('updateBook'),
  'Android must add and change books through the server'
);
assert.ok(
  !windowsApi.includes('book-{Guid.NewGuid()}'),
  'Windows must not invent book ids any more'
);
assert.ok(
  windowsApi.includes('"/api/books"') && windowsApi.includes('UpdateBookAsync'),
  'Windows must add and change books through the server'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/ui/screens/BookSheet.kt').includes(
    'onStatus'
  ),
  'Android must offer the shelf actions (finished, waiting pile, set aside)'
);

// A reading must survive the process dying: forty minutes of an e-book is not
// re-readable because Android reclaimed the app.
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/data/SessionStore.kt').includes(
    'sessionDraftJson'
  ),
  'Android must keep an in-progress session on disk'
);
assert.ok(
  androidViewModel.includes('restoreDraft') && androidViewModel.includes('persistDraft'),
  'Android must save a live session and bring it back paused'
);

// ---- Scanning a book, not just a page --------------------------------------
//
// The website can scan a book's cover to shelve it. Both native clients can too,
// with the OCR they already carry, and all three check the ISBN checksum so a
// price on the back cover is not mistaken for a book.

assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/data/PageScanner.kt').includes(
    'fun findIsbn'
  ),
  'Android must be able to read an ISBN off a cover'
);
assert.ok(
  read('native/windows/Booklit.Windows/Services/PageScanner.cs').includes('public static string? FindIsbn'),
  'Windows must be able to read an ISBN off a cover'
);
for (const [name, source] of [
  ['Android', read('native/android/app/src/main/java/com/booklit/reader/data/PageScanner.kt')],
  ['Windows', read('native/windows/Booklit.Windows/Services/PageScanner.cs')],
  ['the website', read('src/lib/domain/isbn.ts')],
] as const) {
  assert.ok(source.includes('97[89]'), `${name} must look for ISBN-13 prefixes`);
  assert.ok(source.includes('% 11'), `${name} must check the ISBN-10 checksum`);
}
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/ui/screens/AddBookDialog.kt').includes(
    'Scan a book'
  ),
  'the Android add-a-book sheet needs the scan button'
);
assert.ok(
  read('native/windows/Booklit.Windows/Pages/AddBookDialog.cs').includes('Scan a book'),
  'the Windows add-a-book dialog needs the scan button'
);

// ---- Discovery: the same shortlist on every client -------------------------
//
// The website ranks readers and books against the reader's own shelf on the
// server. A phone that invented its own recommendations would be a different
// product with the same logo.

const discoverScreen = read(
  'native/android/app/src/main/java/com/booklit/reader/ui/screens/DiscoverScreen.kt'
);
assert.ok(
  androidApi.includes('/api/discover'),
  'Android must ask the server for discovery, not compute its own'
);
assert.ok(
  androidViewModel.includes('fun loadDiscover') && androidViewModel.includes('fun addDiscoveredBook'),
  'Android must load the shortlist and be able to shelve a suggestion'
);
for (const part of ['taste', 'readers', 'books']) {
  assert.ok(
    discoverScreen.includes(part),
    `the Android Discover screen must show ${part}`
  );
}
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/ui/NativeShell.kt').includes(
    'Destination.Discover'
  ),
  'Discover must be a real destination in the Android shell'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/data/Models.kt').includes(
    'data class Discovery'
  ),
  'Android needs the discovery shapes it parses'
);

// Windows shows the same shortlist on its own page.
const windowsDiscover = read('native/windows/Booklit.Windows/Pages/DiscoverPage.xaml.cs');
assert.ok(
  read('native/windows/Booklit.Windows/Services/ApiClient.cs').includes('/api/discover'),
  'Windows must ask the server for discovery too'
);
assert.ok(
  windowsDiscover.includes('Taste') &&
    windowsDiscover.includes('ReaderPanel') &&
    windowsDiscover.includes('BookPanel'),
  'the Windows Discover page must show taste, readers and books'
);
assert.ok(
  read('native/windows/Booklit.Windows/MainWindow.xaml').includes('x:Name="DiscoverNav"'),
  'Discover must be reachable from the Windows rail'
);
assert.ok(
  read('native/windows/Booklit.Windows/Models.cs').includes('public sealed record Discovery'),
  'Windows needs the discovery shapes it parses'
);

// ---- You can edit your own page from the phone ------------------------------
//
// The website has always let a reader change their name, their bio and who may
// find them. A phone that can only read the profile is a different product.

assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/data/BooklitRepository.kt').includes(
    'suspend fun saveProfile'
  ),
  'Android must be able to write the profile it shows'
);
assert.ok(
  androidViewModel.includes('fun saveProfile'),
  'the Android view model must expose profile editing'
);
const androidProfile = read('native/android/app/src/main/java/com/booklit/reader/ui/screens/ProfileScreen.kt');
for (const field of ['Your name', 'A few words about you', 'Who can see your page', 'Save my page']) {
  assert.ok(androidProfile.includes(field), `the Android profile must offer "${field}"`);
}
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/data/Models.kt').includes('fun toPatch'),
  'the profile write must carry the server-side field names'
);

// ---- The whole record is readable, not only the last handful -----------------
assert.ok(
  read('native/windows/Booklit.Windows/MainWindow.xaml').includes('x:Name="SessionsNav"') &&
    read('native/windows/Booklit.Windows/MainWindow.xaml.cs').includes('SessionsNav_Click') &&
    read('native/windows/Booklit.Windows/Pages/SessionsPage.xaml.cs').includes('EvidenceLine'),
  'the desktop must be able to read back every session, with its evidence'
);
assert.ok(
  !read('native/android/app/src/main/java/com/booklit/reader/ui/screens/MoreScreens.kt').includes(
    'sessions.take(12)'
  ),
  'the phone must list every session, not the last twelve'
);

// ---- The passage check reaches both natives ---------------------------------
// A question is only a check if the client shows it and the server marks it. Both
// natives ask for the signed question and send the token back with the session —
// neither decides its own verdict, and neither can, because the answer lives
// inside the signed token on the server.
const phoneApi = read('native/android/app/src/main/java/com/booklit/reader/data/ApiClient.kt');
const phoneVm = read('native/android/app/src/main/java/com/booklit/reader/BooklitViewModel.kt');
const phoneFlow = read('native/android/app/src/main/java/com/booklit/reader/ui/screens/SessionFlow.kt');
assert.ok(
  phoneApi.includes('/api/verify/comprehension-challenge'),
  'the phone must ask the server for its passage check'
);
assert.match(
  phoneVm,
  /comprehension = live\.checkToken/,
  'the phone must send the signed token with the session'
);
assert.match(
  phoneFlow,
  /session\.checkPrompt\?/,
  'the phone must actually show the check to the reader'
);
assert.match(phoneFlow, /onCheckChoice/, 'the phone must let the reader choose an option');

const desktopApi = read('native/windows/Booklit.Windows/Services/ApiClient.cs');
const desktopDialog = read('native/windows/Booklit.Windows/Pages/SessionDialog.cs');
assert.ok(
  desktopApi.includes('/api/verify/comprehension-challenge'),
  'the desktop must ask the server for its passage check'
);
assert.match(
  desktopDialog,
  /\["chosenIndex"\] = picked/,
  'the desktop must send the choice with the token'
);
assert.match(
  desktopDialog,
  /live\.CheckPrompt/,
  'the desktop must actually show the check to the reader'
);
assert.ok(
  !/correctIndex/.test(phoneApi + phoneVm + phoneFlow + desktopApi + desktopDialog),
  'no native may read an answer out of a response: the server holds it'
);

// ---- The book says how it is read --------------------------------------------
// The web has always opened a session in the book's own medium. Both natives used
// to open everything as paper, which asks someone reading on a screen to photograph
// it. The book's `medium_default` now decides the mode on every client.
const phoneModels = read('native/android/app/src/main/java/com/booklit/reader/data/Models.kt');
assert.match(phoneModels, /medium_default/, 'the phone must read the book’s medium');
assert.match(
  phoneVm,
  /medium = if \(book\.mediumDefault == "ebook"\) "ebook" else "physical"/,
  'the phone must open the session in that medium'
);
const desktopModels = read('native/windows/Booklit.Windows/Models.cs');
assert.match(desktopModels, /medium_default/, 'the desktop must read the book’s medium');
assert.match(
  desktopDialog,
  /medium\.SelectedIndex = book\.IsEbookByDefault \? 1 : 0/,
  'the desktop must preselect that medium'
);
assert.match(
  desktopDialog,
  /ApplyMedium\(\);/,
  'the desktop must apply the preselect before the reader touches the picker'
);

// ---- The voice check: heard on the device, judged and signed by the server ----
// A native voice check is only worth something if the server signs the verdict.
// Both clients listen with the platform's own recogniser (so no audio leaves the
// machine), post the transcript, and carry the *receipt* into scoring. Neither
// reports a voice verdict of its own.
const phoneVoiceApi = read('native/android/app/src/main/java/com/booklit/reader/data/ApiClient.kt');
const phoneSheet = read('native/android/app/src/main/java/com/booklit/reader/ui/screens/SessionFlow.kt');
assert.ok(phoneVoiceApi.includes('/api/verify-speech'), 'the phone must post its voice check');
assert.match(phoneVoiceApi, /multipart\/form-data/, 'the phone must send it the way the route reads it');
assert.match(
  phoneSheet,
  /ACTION_RECOGNIZE_SPEECH/,
  'the phone must use its own speech recogniser'
);
assert.match(phoneVm, /voiceReceipt = live\.voiceReceipt/, 'the phone must send the signed receipt with the session');

const desktopVoiceApi = read('native/windows/Booklit.Windows/Services/ApiClient.cs');
assert.ok(desktopVoiceApi.includes('/api/verify-speech'), 'the desktop must post its voice check');
assert.match(desktopVoiceApi, /MultipartFormDataContent/, 'the desktop must send a multipart body');
assert.match(desktopDialog, /SpeechRecognizer/, 'the desktop must use the platform recogniser');
assert.match(desktopDialog, /live\.VoiceReceipt/, 'the desktop must send the signed receipt with the session');

for (const [client, source] of [
  ['phone', phoneVoiceApi + phoneVm + phoneSheet],
  ['desktop', desktopVoiceApi + desktopDialog],
] as const) {
  assert.ok(
    !/voice_check_result/.test(source),
    `the ${client} must not report a voice verdict of its own`
  );
}
assert.match(
  read('src/app/api/verify-speech/route.ts'),
  /issueVoiceReceipt/,
  'the voice route must sign what it heard'
);
assert.match(
  read('src/app/api/sessions/score/route.ts'),
  /readVoiceReceipt/,
  'scoring must read the signed voice receipt, not the client’s word'
);

// ---- The archive is a round trip on the clients too --------------------------
// Exporting a record a reader cannot load back is a printout, not a backup. Both
// natives ask the same route the website asks, and both offer it in the UI.
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/data/ApiClient.kt').includes(
    '/api/account/import'
  ),
  'the phone must restore through /api/account/import'
);
assert.ok(
  read('native/windows/Booklit.Windows/Services/ApiClient.cs').includes('/api/account/import'),
  'the desktop must restore through /api/account/import'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/ui/screens/ProfileScreen.kt').includes(
    'onRestoreArchive'
  ),
  'the phone must offer the restore, not only the endpoint'
);
assert.ok(
  read('native/windows/Booklit.Windows/Pages/ProfilePage.xaml').includes('Restore from archive'),
  'the desktop must offer the restore, not only the endpoint'
);

// ---- The seal's new teeth reach every client ---------------------------------
// A rule the server applies to evidence a client never sends is a rule that
// never runs. Both natives must ship page turns, recall lines and the timed
// checks, or the cadence test and the fingerprint check have nothing to read.
assert.ok(
  read('native/windows/Booklit.Windows/Pages/SessionDialog.cs').includes('["pageTurns"]') &&
    read('native/windows/Booklit.Windows/Pages/SessionDialog.cs').includes('["anchors"]'),
  'the desktop must send page turns and recall lines with an e-reader session'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/BooklitViewModel.kt').includes('"pageTurns"') &&
    read('native/android/app/src/main/java/com/booklit/reader/BooklitViewModel.kt').includes('"anchors"'),
  'the phone must send page turns and recall lines with an e-reader session'
);

// One cadence rule, three languages. The server refuses a metronome; the two
// clients warn about the same pattern with the same numbers while there is still
// time to read differently.
const sealDomain = read('src/lib/domain/ereaderSeal.ts');
const sealKotlin = read('native/android/app/src/main/java/com/booklit/reader/data/EreaderSeal.kt');
const sealCSharp = read('native/windows/Booklit.Windows/Services/EreaderCredit.cs');
for (const [label, source] of [
  ['the domain', sealDomain],
  ['Android', sealKotlin],
  ['Windows', sealCSharp],
] as const) {
  assert.match(source, /MIN_CADENCE_GAPS\s*=\s*10/, `${label} must share the cadence gap floor`);
}
assert.match(sealDomain, /MIN_CADENCE_CV\s*=\s*0\.15/, 'the domain cadence threshold moved');
assert.match(sealKotlin, /MIN_CADENCE_CV\s*=\s*0\.15/, 'Android cadence threshold drifted');
assert.match(sealCSharp, /MIN_CADENCE_CV\s*=\s*0\.15/, 'Windows cadence threshold drifted');
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/ui/screens/SessionFlow.kt').includes(
    'EreaderSeal.metronomicCadence'
  ),
  'the phone must show the cadence warning, not just compute it'
);
assert.ok(
  read('native/windows/Booklit.Windows/Services/SessionRunner.cs').includes(
    'EreaderCredit.MetronomicCadence'
  ),
  'the desktop must show the cadence warning, not just compute it'
);

// ---- The evidence travels with the session, and is quoted, not re-invented ---
assert.ok(
  read('src/lib/domain/evidence.ts').includes('describeSessionEvidence') &&
    read('native/android/app/src/main/java/com/booklit/reader/data/Models.kt').includes(
      'evidenceLineOf'
    ) &&
    read('native/windows/Booklit.Windows/Models.cs').includes('class SessionEvidence'),
  'all three clients must describe a session from the evidence the server stored'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/ui/screens/MoreScreens.kt').includes(
    'evidenceLine'
  ) &&
    read('native/windows/Booklit.Windows/Pages/TodayPage.xaml.cs').includes('EvidenceLine'),
  'the phone and the desktop must show the evidence beside the session, not only a badge'
);

// ---- The archive can be taken away, and the account can be torn out ---------
//
// A tracker that will not hand back its own record is asking to be trusted with
// something it will not return, so export and deletion are features, not
// settings: every client offers both, and both go through the server.
for (const [label, path] of [
  ['Android', 'native/android/app/src/main/java/com/booklit/reader/data/ApiClient.kt'],
  ['Windows', 'native/windows/Booklit.Windows/Services/ApiClient.cs'],
] as const) {
  const source = read(path);
  assert.ok(source.includes('/api/account/export'), `${label} must ask the server for the archive`);
  assert.ok(
    /DeleteAccountAsync|fun deleteAccount/.test(source),
    `${label} must be able to delete the account`
  );
}
assert.ok(
  read('src/app/api/account/export/route.ts').includes('buildArchiveCsv') &&
    read('src/lib/domain/archive.ts').includes('ARCHIVE_SESSION_COLUMNS'),
  'the export route and the archive module must stay together'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/ui/screens/ProfileScreen.kt').includes(
    'Tear out this page'
  ) &&
    read('native/windows/Booklit.Windows/Pages/ProfilePage.xaml.cs').includes('Tear out this page'),
  'both natives must ask before deleting, in the same words'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/ui/screens/ProfileScreen.kt').includes(
    'Save JSON'
  ) &&
    read('native/windows/Booklit.Windows/Pages/ProfilePage.xaml').includes('Save archive (JSON)'),
  'both natives offer the archive as JSON and CSV'
);

// ---- Your own page is editable in all four clients --------------------------
const winProfileXaml = read('native/windows/Booklit.Windows/Pages/ProfilePage.xaml');
const winProfileCode = read('native/windows/Booklit.Windows/Pages/ProfilePage.xaml.cs');
assert.ok(
  read('native/windows/Booklit.Windows/Models.cs').includes('ToPatch(') &&
    read('native/windows/Booklit.Windows/Services/ApiClient.cs').includes('SyncItem(reader.Id, "profile"'),
  'the desktop must write the profile row through /api/sync like every other client'
);
for (const control of ['NameBox', 'BioBox', 'GoalBox', 'SaveProfileButton']) {
  assert.ok(winProfileXaml.includes(`x:Name="${control}"`), `the desktop profile must expose ${control}`);
}
for (const word of ['SaveProfileAsync', 'ChosenVisibility()', 'profile_visibility']) {
  assert.ok(
    winProfileCode.includes(word) || read('native/windows/Booklit.Windows/Models.cs').includes(word),
    `the desktop profile editor is missing ${word}`
  );
}
assert.ok(read('native/android/app/src/main/java/com/booklit/reader/ui/screens/ProfileScreen.kt').includes('Save my page'));

// ---- Both natives chart the same fourteen days ------------------------------
assert.ok(
  read('native/windows/Booklit.Windows/Pages/AnalyticsPage.xaml.cs').includes('ChartDays = 14') &&
    read('native/android/app/src/main/java/com/booklit/reader/ui/screens/MoreScreens.kt').includes(
      '(0 until 14)'
    ),
  'the phone and the desktop must chart the same window'
);
assert.ok(
  read('native/windows/Booklit.Windows/MainWindow.xaml').includes('x:Name="AnalyticsNav"') &&
    read('native/windows/Booklit.Windows/MainWindow.xaml.cs').includes('AnalyticsNav_Click'),
  'the desktop rail must reach analytics'
);

// ---- The arena must exist on the desktop too -------------------------------
//
// Challenges and duels are the one place two readers' numbers sit side by side,
// so every client has to read them from the server rather than keep its own.
const arenaPage = read('native/windows/Booklit.Windows/Pages/ArenaPage.xaml.cs');
const arenaModels = read('native/windows/Booklit.Windows/Models.cs');
const arenaApi = read('native/windows/Booklit.Windows/Services/ApiClient.cs');
assert.ok(arenaApi.includes('"/api/challenges"') && arenaApi.includes('"/api/duels"'));
assert.ok(arenaModels.includes('record ChallengeRow(') && arenaModels.includes('record DuelRow('));
assert.ok(arenaPage.includes('JoinChallengeAsync') && arenaPage.includes('AnswerDuelAsync'));
assert.ok(
  read('native/windows/Booklit.Windows/MainWindow.xaml').includes('x:Name="ArenaNav"') &&
    read('native/windows/Booklit.Windows/MainWindow.xaml.cs').includes('ArenaNav_Click'),
  'the desktop rail must reach the arena'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/data/ApiClient.kt').includes('/api/challenges') &&
    read('native/android/app/src/main/java/com/booklit/reader/data/ApiClient.kt').includes('/api/duels'),
  'the phone reads the same arena endpoints'
);

// ---- The credit rule must not drift between the server and the phone --------
//
// A live counter that disagrees with the verdict is a lie told politely. The
// constants and the sum live in two languages, so the build checks both.
const sealTs = read('src/lib/domain/ereaderSeal.ts');
const sealKt = read('native/android/app/src/main/java/com/booklit/reader/data/EreaderSeal.kt');
for (const [tsName, ktName] of [
  ['MAX_DWELL_SECONDS', 'MAX_DWELL_SECONDS'],
  ['TAIL_DWELL_SECONDS', 'TAIL_DWELL_SECONDS'],
  ['MIN_DWELL_SECONDS', 'MIN_DWELL_SECONDS'],
  ['IMPOSSIBLE_DWELL_SECONDS', 'IMPOSSIBLE_DWELL_SECONDS'],
] as const) {
  const tsMatch = new RegExp(`export const ${tsName} = ([^;]+);`).exec(sealTs);
  const ktMatch = new RegExp(`const val ${ktName} = (.+)$`, 'm').exec(sealKt);
  const tsValue = (tsMatch?.[1] ?? '').replace(/\s+/g, '');
  const ktValue = (ktMatch?.[1] ?? '').replace(/\s+/g, '');
  const tsSeconds = tsValue.includes('*60')
    ? String(Number(tsValue.split('*')[0]) * 60)
    : tsValue;
  assert.equal(
    ktValue,
    tsSeconds,
    `${tsName} must be the same number of seconds in ereaderSeal.ts and EreaderSeal.kt`
  );
}
assert.ok(
  sealTs.includes('export function creditBetweenTurns') &&
    sealKt.includes('fun creditedSeconds'),
  'both clients must implement the same credit sum'
);

// The desktop carries the same rule in C#. Its constants must be the same
// seconds, or the number on the Windows screen is not the server's number.
const creditCs = read('native/windows/Booklit.Windows/Services/EreaderCredit.cs');
for (const [tsName, csName] of [
  ['MAX_DWELL_SECONDS', 'MAX_DWELL_SECONDS'],
  ['TAIL_DWELL_SECONDS', 'TAIL_DWELL_SECONDS'],
  ['IMPOSSIBLE_DWELL_SECONDS', 'IMPOSSIBLE_DWELL_SECONDS'],
] as const) {
  const tsMatch = new RegExp(`export const ${tsName} = ([^;]+);`).exec(sealTs);
  const csMatch = new RegExp(`public const int ${csName} = (\\d+);`).exec(creditCs);
  const tsRaw = (tsMatch?.[1] ?? '').replace(/\s+/g, '');
  const tsSeconds = tsRaw.includes('*60') ? String(Number(tsRaw.split('*')[0]) * 60) : tsRaw;
  assert.ok(tsSeconds.length > 0 && csMatch, `${tsName} must be a declared constant in both files`);
  assert.equal(
    csMatch![1],
    tsSeconds,
    `${tsName} must be the same number of seconds in ereaderSeal.ts and EreaderCredit.cs`
  );
}
// The anchor floor travels with the credit rule: a client that accepts what the
// server refuses would let a reader type anything and learn about it an hour later.
for (const name of [
  'MIN_ANCHOR_CHARS',
  'MIN_ANCHOR_WORDS',
  'MIN_ANCHOR_LETTERS',
  'MAX_ANCHOR_WORD_LENGTH',
] as const) {
  const tsMatch = new RegExp(`export const ${name} = (\\d+);`).exec(sealTs);
  const ktMatch = new RegExp(`const val ${name} = (\\d+)`).exec(sealKt);
  const csMatch = new RegExp(`public const int ${name} = (\\d+);`).exec(creditCs);
  assert.ok(tsMatch && ktMatch && csMatch, `${name} must be declared in TypeScript, Kotlin and C#`);
  assert.equal(ktMatch![1], tsMatch![1], `${name} drifted between ereaderSeal.ts and EreaderSeal.kt`);
  assert.equal(csMatch![1], tsMatch![1], `${name} drifted between ereaderSeal.ts and EreaderCredit.cs`);
}
assert.ok(
  !/\\bsplit\(\/\\s\+\/\)[\s\S]{0,80}< 3/.test(
    read('native/android/app/src/main/java/com/booklit/reader/BooklitViewModel.kt')
  ) && !read('native/windows/Booklit.Windows/Services/SessionRunner.cs').includes('.Length < 3)'),
  'neither native may accept a three-word anchor the server would reject'
);
assert.ok(
  read('native/android/app/src/main/java/com/booklit/reader/BooklitViewModel.kt').includes(
    'EreaderSeal.looksLikeProse'
  ) &&
    read('native/windows/Booklit.Windows/Services/SessionRunner.cs').includes('SealAnchor.LooksLikeProse'),
  'both natives must hold the anchor typed at a checkpoint to the prose floor'
);

assert.ok(
  creditCs.includes('public static long CreditedSeconds') &&
    read('native/windows/Booklit.Windows/Services/SessionRunner.cs').includes('EreaderCredit.CreditedSeconds'),
  'the desktop session must show the minutes the seal would credit'
);
assert.ok(
  !read('native/windows/Booklit.Windows/Services/SessionRunner.cs').includes(
    'CreditedMinutes => Math.Round(_foregroundSeconds'
  ),
  'the desktop must not credit foreground time as if the clock were proof'
);
assert.ok(
  androidViewModel.includes('creditedSecondsNow'),
  'the Android session must show the minutes the seal would credit'
);
assert.ok(
  fs.readFileSync(path.join(root, 'src/components/SessionRunnerModal.tsx'), 'utf8').includes(
    'creditedSecondsSoFar'
  ),
  'the website session must show the same figure'
);
assert.ok(
  fs
    .readFileSync(path.join(root, 'src/components/SessionRunnerModal.tsx'), 'utf8')
    .includes('document.hasFocus()'),
  'the web seal must count foreground time only while the tab has focus'
);

console.log(
  '✓ Native client invariants verified (Compose + WinUI 3, bearer auth, shared scoring, notes, four stocks in every client, iOS PWA metadata, CI artifacts).'
);
console.log('✓ E-Reader Seal parity verified (pages turned, foreground clock, recall anchors, no presence taps).');
