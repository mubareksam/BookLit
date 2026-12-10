import { NextRequest, NextResponse } from 'next/server';
import { ensureStoreHydrated, readServerStore, writeServerStore } from '@/lib/server/store';
import { getAuthenticatedUser } from '@/lib/server/auth';
import type { Book, ReadingMedium } from '@/lib/types';

/**
 * Books, written once and written by the server.
 *
 * The native clients used to invent their own book ids and push whole records,
 * which meant the same book could arrive twice (once from the phone, once from
 * the website) and a partial record could wipe a field another part of the app
 * depends on — the word count the pace model reads, for instance. This endpoint
 * is the one place a book is created or changed:
 *
 *   - **add** finds an existing row first (same ISBN, or the same title and
 *     author) and returns it instead of making a second one;
 *   - **update** merges only the fields asked for, so nothing else is lost;
 *   - **remove** deletes the row.
 *
 * Everything is persisted in the database the servers read from, so the same
 * book, shelf and progress appear on every client.
 */

const MAX_PAGE_COUNT = 20000;

function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function findExisting(books: Record<string, Book>, isbn: string | null, title: string, author: string) {
  const wantedTitle = normalise(title);
  const wantedAuthor = normalise(author);
  return Object.values(books).find((book) => {
    if (isbn && book.isbn && book.isbn.replace(/\D/g, '') === isbn.replace(/\D/g, '')) return true;
    return normalise(book.title) === wantedTitle && normalise(book.author ?? '') === wantedAuthor;
  });
}

export async function POST(req: NextRequest) {
  await ensureStoreHydrated();
  const authUser = getAuthenticatedUser(req);
  if (!authUser) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid book payload' }, { status: 400 });
  }

  const store = readServerStore();
  const userId = authUser.id;
  const bucket = store.usersData[userId];
  if (!bucket) {
    return NextResponse.json(
      { error: 'No shelf yet. Save a session or add a book from the website first.' },
      { status: 409 }
    );
  }

  const action = typeof body.action === 'string' ? body.action : 'add';
  const now = new Date().toISOString();
  const books = bucket.books as unknown as Record<string, Book>;

  if (action === 'add') {
    const title = String(body.title ?? '').trim();
    const author = String(body.author ?? 'Unknown').trim() || 'Unknown';
    if (!title) {
      return NextResponse.json({ error: 'A book needs a title.' }, { status: 400 });
    }
    const isbn = typeof body.isbn === 'string' && body.isbn.trim() ? body.isbn.trim() : null;
    const existing = findExisting(books, isbn, title, author);
    if (existing) {
      // Same book, already on the shelf: say so rather than shelving it twice.
      if (existing.status === 'tbr' && body.status && body.status !== 'tbr') {
        existing.status = body.status as Book['status'];
        existing.updated_at = now;
        writeServerStore(store);
      }
      return NextResponse.json({ book: existing, created: false });
    }

    const pageCount = Math.max(
      1,
      Math.min(MAX_PAGE_COUNT, Math.round(Number(body.pageCount ?? body.page_count ?? 0)) || 1)
    );
    const genres = Array.isArray(body.genre) ? body.genre.map(String) : [];
    const book: Book = {
      id: `book-${crypto.randomUUID()}`,
      user_id: userId,
      title,
      author,
      isbn,
      genre: genres as Book['genre'],
      subgenre: [],
      page_count: pageCount,
      current_page: 0,
      word_count_estimate: pageCount * 280,
      difficulty_band: ([1, 2, 3, 4, 5].includes(Number(body.difficulty))
        ? Number(body.difficulty)
        : 3) as Book['difficulty_band'],
      cover_url: typeof body.coverUrl === 'string' && body.coverUrl ? body.coverUrl : null,
      description: String(body.description ?? ''),
      source: 'manual',
      status: (['reading', 'finished', 'tbr', 'paused'].includes(String(body.status))
        ? String(body.status)
        : 'reading') as Book['status'],
      medium_default: (['physical', 'ebook', 'audio'].includes(String(body.medium))
        ? String(body.medium)
        : 'physical') as ReadingMedium,
      rating: null,
      finished_at: null,
      sample_passages: [],
      created_at: now,
      updated_at: now,
    };
    bucket.books[book.id] = book;

    // A book put on the waiting pile belongs on the pile as well as the shelf.
    if (book.status === 'tbr') {
      bucket.tbr = bucket.tbr ?? {};
      bucket.tbr[`tbr-${book.id}`] = {
        id: `tbr-${book.id}`,
        user_id: userId,
        book_id: book.id,
        priority: Object.keys(bucket.tbr).length + 1,
        created_at: now,
        updated_at: now,
      };
    }

    bucket.updatedAt = now;
    writeServerStore(store);
    return NextResponse.json({ book, created: true });
  }

  const bookId = String(body.bookId ?? body.id ?? '');
  const book = books[bookId];
  if (!book) {
    return NextResponse.json({ error: 'No such book on this shelf.' }, { status: 404 });
  }

  if (action === 'update') {
    if (typeof body.status === 'string') {
      if (!['reading', 'finished', 'tbr', 'paused'].includes(body.status)) {
        return NextResponse.json({ error: 'Unknown reading status.' }, { status: 400 });
      }
      book.status = body.status as Book['status'];
      book.finished_at = body.status === 'finished' ? now : null;
      if (body.status === 'finished') book.current_page = book.page_count;
    }
    if (body.currentPage !== undefined || body.current_page !== undefined) {
      const raw = Number(body.currentPage ?? body.current_page);
      if (!Number.isFinite(raw)) {
        return NextResponse.json({ error: 'A page has to be a number.' }, { status: 400 });
      }
      book.current_page = Math.max(0, Math.min(book.page_count, Math.round(raw)));
      if (book.current_page >= book.page_count && book.status === 'reading') {
        book.status = 'finished';
        book.finished_at = now;
      }
    }
    if (body.rating !== undefined) {
      const rating = Number(body.rating);
      book.rating = Number.isFinite(rating) && rating >= 1 && rating <= 5 ? Math.round(rating) : null;
    }
    if (typeof body.medium === 'string' && ['physical', 'ebook', 'audio'].includes(body.medium)) {
      book.medium_default = body.medium as ReadingMedium;
    }
    if (typeof body.title === 'string' && body.title.trim()) book.title = body.title.trim();
    if (typeof body.author === 'string' && body.author.trim()) book.author = body.author.trim();
    book.updated_at = now;

    if (book.status !== 'tbr' && bucket.tbr) {
      for (const [id, item] of Object.entries(bucket.tbr)) {
        if ((item as { book_id?: string }).book_id === book.id) delete bucket.tbr[id];
      }
    }

    bucket.updatedAt = now;
    writeServerStore(store);
    return NextResponse.json({ book, created: false });
  }

  if (action === 'remove') {
    delete bucket.books[bookId];
    if (bucket.tbr) {
      for (const [id, item] of Object.entries(bucket.tbr)) {
        if ((item as { book_id?: string }).book_id === bookId) delete bucket.tbr[id];
      }
    }
    bucket.updatedAt = now;
    writeServerStore(store);
    return NextResponse.json({ removed: bookId });
  }

  return NextResponse.json({ error: 'Unknown book action.' }, { status: 400 });
}
