import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Android / iOS shell for Booklit.
 *
 * The reader talks to the same deployed Next.js app as the website, so accounts,
 * tethers, sparks and reading history stay identical on every device.
 *
 *   BOOKLIT_APP_URL=https://your-app.onrender.com npx cap sync android
 *
 * Without BOOKLIT_APP_URL the shell loads the bundled offline card in native-web/.
 */
const appUrl = (process.env.BOOKLIT_APP_URL || '').trim();

const config: CapacitorConfig = {
  appId: 'com.booklit.reader',
  appName: 'Booklit',
  webDir: 'native-web',
  backgroundColor: '#FBF7EF',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: process.env.NODE_ENV !== 'production',
  },
  ios: {
    contentInset: 'always',
    limitsNavigationsToAppBoundDomains: false,
  },
  ...(appUrl
    ? {
        server: {
          url: appUrl,
          cleartext: appUrl.startsWith('http://'),
          androidScheme: 'https',
        },
      }
    : {}),
};

export default config;
