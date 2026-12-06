import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Native packaging invariants (static, no toolchain required).
 *
 * The desktop and Android shells are configuration + a thin native layer, so the
 * things that silently break releases are: a missing entry point, weakened
 * WebView security, missing camera/mic permissions, or a store/package id drift.
 * This guards all of them so `npm test` fails before a bad build ships.
 */
function readJson(file: string) {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
}

function read(file: string) {
  return fs.readFileSync(file, 'utf8');
}

function runNativeChecks() {
  const root = process.cwd();
  const pkg = readJson(path.join(root, 'package.json'));

  // 1. Electron entry point exists and is wired into package.json + builder.
  const mainFile = path.join(root, 'electron', 'main.cjs');
  const preloadFile = path.join(root, 'electron', 'preload.cjs');
  assert.ok(fs.existsSync(mainFile), 'electron/main.cjs must exist');
  assert.ok(fs.existsSync(preloadFile), 'electron/preload.cjs must exist');
  assert.equal(pkg.main, 'electron/main.cjs', 'package.json main must point at the desktop shell');

  const main = read(mainFile);
  assert.match(main, /contextIsolation:\s*true/, 'contextIsolation must stay on');
  assert.match(main, /nodeIntegration:\s*false/, 'nodeIntegration must stay off');
  assert.match(main, /sandbox:\s*true/, 'renderer sandbox must stay on');
  assert.match(main, /setWindowOpenHandler/, 'external links must be intercepted');
  assert.match(main, /BOOKLIT_APP_URL/, 'the deployment URL must be configurable');

  const builderFile = path.join(root, 'electron-builder.yml');
  assert.ok(fs.existsSync(builderFile), 'electron-builder.yml must exist');
  const builder = read(builderFile);
  assert.match(builder, /appId:\s*com\.booklit\.reader/, 'stable Windows app id');
  assert.match(builder, /target:\s*nsis|-\s*target:\s*nsis/, 'Windows must ship an NSIS installer');
  assert.match(builder, /portable/, 'Windows must also offer a portable build');
  assert.ok(
    fs.existsSync(path.join(root, 'electron-resources', 'icon.png')),
    'installer icon must exist'
  );

  // 2. Capacitor config + generated Android project.
  const capConfig = path.join(root, 'capacitor.config.ts');
  assert.ok(fs.existsSync(capConfig), 'capacitor.config.ts must exist');
  const cap = read(capConfig);
  assert.match(cap, /appId:\s*'com\.booklit\.reader'/, 'Android application id must match the desktop');
  assert.match(cap, /webDir:\s*'native-web'/, 'offline fallback directory must be declared');
  assert.ok(fs.existsSync(path.join(root, 'native-web', 'index.html')), 'offline card must exist');
  assert.ok(fs.existsSync(path.join(root, 'android', 'app', 'build.gradle')), 'android project must be committed');

  const manifest = read(path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'));
  for (const permission of [
    'android.permission.INTERNET',
    'android.permission.CAMERA',
    'android.permission.RECORD_AUDIO',
  ]) {
    assert.match(manifest, new RegExp(permission.replace(/\./g, '\\.')), `manifest must request ${permission}`);
  }
  assert.match(manifest, /usesCleartextTraffic="false"/, 'cleartext HTTP must stay disabled');

  const activity = read(
    path.join(root, 'android', 'app', 'src', 'main', 'java', 'com', 'booklit', 'reader', 'MainActivity.java')
  );
  assert.match(activity, /requestPermissions/, 'runtime camera/mic permissions must be requested');

  // 3. Launch theming (no white flash, branded splash) and icons.
  const styles = read(path.join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'styles.xml'));
  assert.match(styles, /booklitBackground/, 'launch theme must use the Booklit background');
  for (const dpi of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    assert.ok(
      fs.existsSync(
        path.join(root, 'android', 'app', 'src', 'main', 'res', `mipmap-${dpi}`, 'ic_launcher.png')
      ),
      `launcher icon missing for ${dpi}`
    );
  }

  // 4. Build automation exists for both platforms.
  const workflow = path.join(root, '.github', 'workflows', 'native-builds.yml');
  assert.ok(fs.existsSync(workflow), 'CI workflow that builds the native apps must exist');
  const ci = read(workflow);
  assert.match(ci, /android-actions\/setup-android/, 'CI must install the Android SDK');
  assert.match(ci, /assembleDebug|assembleRelease/, 'CI must build an APK');
  assert.match(ci, /electron-builder --win/, 'CI must build the Windows installer');

  console.log('✓ Native packaging invariants verified (Electron security, Android permissions, CI builds).');
}

try {
  runNativeChecks();
} catch (err) {
  console.error('✗ Native verification failed:', err);
  process.exit(1);
}
