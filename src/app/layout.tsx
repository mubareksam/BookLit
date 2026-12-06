import type { Metadata, Viewport } from 'next';
// Bundled locally (no third-party font requests): display serif, UI sans, hand.
import '@fontsource-variable/fraunces';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/caveat';
import './globals.css';
import { BooklitProvider } from '@/context/BooklitContext';
import { THEME_BOOTSTRAP_SCRIPT } from '@/lib/theme';
import { ToastHost } from '@/components/ToastHost';
import { RecoveryCodeHost } from '@/components/RecoveryCodeHost';
import { IosSplashLinks } from '@/components/IosSplashLinks';

export const metadata: Metadata = {
  title: 'Booklit — read for real',
  description:
    'A verified reading desk: log real pages, keep an honest streak, tether with other readers, and compete in live reading challenges — with proof, not screenshots.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    // Paper, not black: the status bar must look like the page it sits on.
    statusBarStyle: 'default',
    title: 'Booklit',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icons/icon-192.svg', sizes: '192x192', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  applicationName: 'Booklit',
  formatDetection: { telephone: false, address: false, email: false },
  other: {
    // iOS reads these instead of (and in addition to) the web manifest.
    'mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-title': 'Booklit',
    'apple-mobile-web-app-status-bar-style': 'default',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FBF7EF' },
    { media: '(prefers-color-scheme: dark)', color: '#12100C' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Paint the saved light/dark theme before hydration (no white flash). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
      </head>
      <body>
        <IosSplashLinks />
        <BooklitProvider>
          {children}
          <ToastHost />
          <RecoveryCodeHost />
        </BooklitProvider>
      </body>
    </html>
  );
}
