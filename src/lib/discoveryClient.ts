'use client';

import { BookGenre } from '@/lib/types';

export interface DiscoveredReader {
  userId: string;
  username: string;
  displayName: string;
  score: number;
  sharedGenres: BookGenre[];
  reasons: string[];
  isFollowing: boolean;
  isTethered: boolean;
  currentlyReading: string[];
}

export interface DiscoveredBook {
  seed: {
    catalogId: string;
    title: string;
    author: string;
    isbn: string;
    genre: BookGenre[];
    subgenre: string[];
    page_count: number;
    word_count_estimate: number;
    difficulty_band: 1 | 2 | 3 | 4 | 5;
    cover_color: string;
    description: string;
    source: 'OpenLibrary' | 'GoogleBooks';
    sample_passages: unknown[];
  };
  score: number;
  estimatedMinutes: number;
  reasons: string[];
}

export interface DiscoveryResult {
  taste: {
    topGenres: BookGenre[];
    summary: string;
    confidence: number;
    minutesPerDay: number;
    finishedCount: number;
  };
  readers: DiscoveredReader[];
  books: DiscoveredBook[];
}

/**
 * One shot at the server's matching engine. Failures are silent by design — a
 * discovery panel that throws an error toast is worse than one that is absent.
 */
export async function fetchDiscovery(limit = 6): Promise<DiscoveryResult | null> {
  try {
    const res = await fetch(`/api/discover?limit=${limit}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as DiscoveryResult;
    return {
      taste: data.taste,
      readers: Array.isArray(data.readers) ? data.readers : [],
      books: Array.isArray(data.books) ? data.books : [],
    };
  } catch {
    return null;
  }
}
