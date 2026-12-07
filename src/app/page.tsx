import { BooklitShell } from '@/components/BooklitShell';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ServerHero } from '@/components/ServerHero';

/**
 * The page is a server component, so the marketing copy below is in the HTML
 * before any JavaScript runs. `BooklitShell` removes that block once it knows who
 * is looking, which also keeps cold starts from showing an empty screen.
 */
export default function HomePage() {
  return (
    <ErrorBoundary>
      <ServerHero />
      <BooklitShell />
      <script
        type="application/ld+json"
        // Structured data so the tagline and the app's purpose are machine-readable.
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: 'Booklit',
            applicationCategory: 'LifestyleApplication',
            operatingSystem: 'Web, Android, Windows',
            slogan: 'Read for real. Prove it.',
            description:
              'A verified reading desk: log real pages, keep an honest streak, tether with other readers, and compete in live reading challenges — with proof, not screenshots.',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          }),
        }}
      />
    </ErrorBoundary>
  );
}
