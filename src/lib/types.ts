import { z } from 'zod';

export const BOOK_GENRES = [
  'literary_fiction',
  'fiction',
  'light_fiction',
  'general_nonfiction',
  'history',
  'academic',
  'technical',
  'religious',
  'poetry',
  'reference',
  'childrens',
  'philosophy',
] as const;

export type BookGenre = (typeof BOOK_GENRES)[number];

export const GENRE_META: Record<
  BookGenre,
  {
    label: string;
    priorWpm: number;
    priorSd: number;
    ceilingWpm: number;
    wordsPerPageDefault: number;
    defaultDifficulty: 1 | 2 | 3 | 4 | 5;
    adjacent: BookGenre[];
    badgeColor: string;
  }
> = {
  light_fiction: {
    label: 'Genre Fiction',
    priorWpm: 290,
    priorSd: 45,
    ceilingWpm: 460,
    wordsPerPageDefault: 265,
    defaultDifficulty: 2,
    adjacent: ['fiction', 'literary_fiction', 'childrens'],
    badgeColor: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  fiction: {
    label: 'Contemporary Fiction',
    priorWpm: 265,
    priorSd: 42,
    ceilingWpm: 430,
    wordsPerPageDefault: 275,
    defaultDifficulty: 2,
    adjacent: ['literary_fiction', 'light_fiction', 'history'],
    badgeColor: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
  },
  literary_fiction: {
    label: 'Literary Fiction',
    priorWpm: 255,
    priorSd: 40,
    ceilingWpm: 400,
    wordsPerPageDefault: 290,
    defaultDifficulty: 3,
    adjacent: ['fiction', 'poetry', 'philosophy'],
    badgeColor: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  },
  general_nonfiction: {
    label: 'Nonfiction',
    priorWpm: 240,
    priorSd: 38,
    ceilingWpm: 390,
    wordsPerPageDefault: 300,
    defaultDifficulty: 3,
    adjacent: ['history', 'reference', 'philosophy'],
    badgeColor: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  history: {
    label: 'History & Biography',
    priorWpm: 225,
    priorSd: 36,
    ceilingWpm: 365,
    wordsPerPageDefault: 320,
    defaultDifficulty: 3,
    adjacent: ['general_nonfiction', 'academic', 'religious'],
    badgeColor: 'bg-amber-500/10 text-amber-800 dark:text-amber-300',
  },
  philosophy: {
    label: 'Philosophy',
    priorWpm: 175,
    priorSd: 32,
    ceilingWpm: 295,
    wordsPerPageDefault: 310,
    defaultDifficulty: 4,
    adjacent: ['academic', 'religious', 'literary_fiction'],
    badgeColor: 'bg-purple-500/10 text-purple-700 dark:text-purple-300',
  },
  religious: {
    label: 'Religious & Contemplative',
    priorWpm: 170,
    priorSd: 34,
    ceilingWpm: 290,
    wordsPerPageDefault: 330,
    defaultDifficulty: 4,
    adjacent: ['philosophy', 'history', 'poetry'],
    badgeColor: 'bg-yellow-500/10 text-yellow-800 dark:text-yellow-300',
  },
  reference: {
    label: 'Reference',
    priorWpm: 185,
    priorSd: 38,
    ceilingWpm: 330,
    wordsPerPageDefault: 340,
    defaultDifficulty: 3,
    adjacent: ['technical', 'general_nonfiction', 'academic'],
    badgeColor: 'bg-slate-500/10 text-slate-700 dark:text-slate-300',
  },
  academic: {
    label: 'Academic & Research',
    priorWpm: 155,
    priorSd: 28,
    ceilingWpm: 270,
    wordsPerPageDefault: 370,
    defaultDifficulty: 5,
    adjacent: ['technical', 'philosophy', 'history'],
    badgeColor: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
  },
  technical: {
    label: 'Technical & Engineering',
    priorWpm: 145,
    priorSd: 28,
    ceilingWpm: 260,
    wordsPerPageDefault: 340,
    defaultDifficulty: 5,
    adjacent: ['academic', 'reference', 'general_nonfiction'],
    badgeColor: 'bg-cyan-500/10 text-cyan-800 dark:text-cyan-300',
  },
  poetry: {
    label: 'Poetry',
    priorWpm: 130,
    priorSd: 30,
    ceilingWpm: 235,
    wordsPerPageDefault: 140,
    defaultDifficulty: 4,
    adjacent: ['literary_fiction', 'religious', 'philosophy'],
    badgeColor: 'bg-pink-500/10 text-pink-700 dark:text-pink-300',
  },
  childrens: {
    label: "Children's",
    priorWpm: 275,
    priorSd: 48,
    ceilingWpm: 440,
    wordsPerPageDefault: 180,
    defaultDifficulty: 1,
    adjacent: ['light_fiction', 'fiction'],
    badgeColor: 'bg-teal-500/10 text-teal-700 dark:text-teal-300',
  },
};

export type ReadingGoalType = 'books_year' | 'minutes_day' | 'pages_day';
export type ReadingMedium = 'physical' | 'ebook' | 'audio';
export type VerificationTier = 'none' | 'passive' | 'active' | 'escalated';
export type VerificationEventType =
  | 'scan_start'
  | 'scan_end'
  | 'voice_check'
  | 'comprehension_check'
  | 'focus_return';
export type VerificationResult = 'pass' | 'fail' | 'inconclusive';

export interface ReminderWindow {
  id: string;
  label: string;
  startTime: string;
  durationMinutes: number;
  days: number[];
  enabled: boolean;
  channel: 'local_push' | 'email_fallback';
}

export interface UserSettings {
  comprehensionOptIn: boolean;
  challengeMode: boolean;
  retainAudioForDebug: boolean;
  whisperModeDefault: boolean;
  analyticsConsent: boolean;
  notificationsPromptedAfterFirstSession: boolean;
  notificationsEnabled: boolean;
  cameraExplainerSeen: boolean;
  micExplainerSeen: boolean;
  streakInsuranceAvailable: boolean;
  streakInsuranceLastUsedMonth: string | null;
  /** Warm Paper · Night Reading · Eye-Care (sepia) · Paper/E-Ink · system. */
  themePreference: 'system' | 'light' | 'dark' | 'sepia' | 'eink';
  reminderWindows: ReminderWindow[];
}

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  display_name: string;
  bio?: string;
  profile_visibility?: 'public' | 'private';
  auth_provider: 'email_password' | 'magic_link' | 'google' | 'apple';
  timezone: string;
  created_at: string;
  reading_goal_type: ReadingGoalType;
  reading_goal_target: number;
  preferred_genres: BookGenre[];
  strike_count: number;
  streak_count: number;
  last_verified_session_at: string | null;
  settings_json: UserSettings;
}

export interface PassageSample {
  pageStart: number;
  pageEnd: number;
  excerpt: string;
  question?: {
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  };
}

export interface Book {
  id: string;
  user_id: string;
  title: string;
  author: string;
  isbn: string | null;
  genre: BookGenre[];
  subgenre: string[];
  page_count: number;
  current_page: number;
  word_count_estimate: number;
  difficulty_band: 1 | 2 | 3 | 4 | 5;
  cover_url: string | null;
  description: string;
  source: 'manual' | 'OpenLibrary' | 'GoogleBooks';
  status: 'reading' | 'finished' | 'tbr' | 'paused';
  medium_default: ReadingMedium;
  rating: number | null;
  finished_at: string | null;
  sample_passages: PassageSample[];
  created_at: string;
  updated_at: string;
}

export interface SessionFlag {
  code:
    | 'implausible_speed'
    | 'clock_anomaly'
    | 'excessive_background_soft'
    | 'pace_variance'
    | 'voice_inconclusive'
    | 'voice_failed'
    | 'comprehension_missed'
    | 'ocr_low_confidence'
    | 'duplicate_scan_frame'
    | 'silent_audio_rejected'
    | 'ereader_no_progress'
    | 'ereader_attention_missed'
    | 'scan_text_mismatch'
    | 'scan_flat_screen'
    | 'scan_challenge_failed'
    | 'scan_under_review'
    | 'ereader_unsealed'
    | 'ereader_thin_seal'
    | 'ereader_pages_unproven'
    | 'ereader_anchor_repeated'
    | 'ereader_backgrounded'
    | 'ereader_stalled'
    | 'low_visibility'
    | 'chunk_skipped'
    | 'speed_vs_aggregate'
    | 'double_booked'
    | 'recycled_anchor'
    | 'past_the_last_page';
  severity: 'info' | 'soft' | 'escalated';
  label: string;
  explanation: string;
  cureHint: string;
}


/**
 * A page scan the engine could not settle on its own.
 *
 * Partial evidence is never silently accepted or silently thrown away: it goes
 * to this queue with the reasons, and a human sees the numbers the machine saw.
 */
export interface ScanReviewItem {
  id: string;
  user_id: string;
  book_id: string;
  expected_page: number;
  detected_page: number;
  verdict: 'partial';
  confidence: number;
  text_match_ratio: number | null;
  geometry_score: number | null;
  flat_screen_suspected: boolean;
  reasons: string[];
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
  resolved_at?: string | null;
  resolution_note?: string | null;
}

/** A page the reader has already photographed, kept as text for later challenges. */
export interface ScanTranscript {
  page: number;
  text: string;
  captured_at: string;
  confidence: number;
}

export interface ReadingSession {
  id: string;
  user_id: string;
  book_id: string;
  medium: ReadingMedium;
  started_at: string;
  ended_at: string;
  start_page: number;
  end_page: number;
  start_char_offset?: number | null;
  end_char_offset?: number | null;
  verified: boolean;
  live_camera_verified?: boolean;
  challenge_eligible?: boolean;
  challenge_id?: string | null;
  verification_tier: VerificationTier;
  /** Honest Rate on the 0–1000 scale (1000 = fully consistent verified history). */
  trust_score: number;
  /** Explicit scale marker so legacy 0–100 history can be lifted automatically. */
  trust_scale?: number;
  predicted_minutes: number;
  actual_minutes: number;
  wpm_observed: number;
  wpm_expected_range_low: number;
  wpm_expected_range_high: number;
  flags_json: SessionFlag[];
  strike_issued: boolean;
  strike_cured_at?: string | null;
  cure_session_id: string | null;
  is_cure_for_session_id?: string | null;
  synced?: boolean;
  notes?: string;
  /**
   * Fingerprints (short hashes) of the recall lines typed during an e-reader
   * session — never the lines themselves. They are kept so a line reused across
   * sessions can be recognised without Booklit storing what the reader typed.
   */
  ereader_anchors?: string[];
  /**
   * What proved this session, stored beside it rather than recomputed later:
   * scan verdicts, the possession challenge, the E-Reader Seal and the digital
   * counters. This is the record a moderator reads, and it lives in the database
   * with the session, not only in a client's memory.
   */
  evidence?: SessionEvidence | null;
}

export interface SessionEvidence {
  scan?: {
    start?: { verdict: string; textMatchRatio: number | null; geometryScore: number | null; flatScreenSuspected: boolean } | null;
    end?: { verdict: string; textMatchRatio: number | null; geometryScore: number | null; flatScreenSuspected: boolean } | null;
    challenge?: { attempted: boolean; passed: boolean; page?: number } | null;
    underReview?: boolean;
  } | null;
  ereaderSeal?: {
    verdict: 'sealed' | 'thin' | 'reject';
    creditedSeconds: number;
    coverage: number;
    turns: number;
    claimedPages: number;
    medianDwellSeconds: number;
    impossibleTurns: number;
    repeatedAnchors: number;
    longestGapSeconds: number;
    /** Even-spacing of the turns, and whether they were too even to be a reader. */
    cadenceCv?: number;
    metronomic?: boolean;
    anchorFingerprints?: string[];
    reasons: string[];
  } | null;
  digital?: {
    visiblePageRatio?: number | null;
    eligiblePages?: number | null;
    chunkDwellSatisfied?: boolean | null;
    comprehensionProbes?: { asked: number; passed: number } | null;
    aggregateWpm?: number | null;
  } | null;
  /**
   * The passage check: which page it came from and what the *server* decided.
   * A client that reports its own pass gets nothing for it.
   */
  comprehension?: {
    result: 'pass' | 'fail';
    page: number | null;
    source: 'scan' | 'sample' | 'unknown';
  } | null;
}

export interface VerificationEvent {
  id: string;
  user_id: string;
  session_id: string;
  type: VerificationEventType;
  result: VerificationResult;
  confidence: number;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface TBRItem {
  id: string;
  user_id: string;
  book_id: string | null;
  free_text_title?: string;
  free_text_author?: string;
  free_text_genre?: BookGenre;
  priority: number;
  planned_start_date: string | null;
  reminder_enabled: boolean;
  completed_at: string | null;
  notes: string;
  created_at: string;
}

export interface DailyAggregate {
  id: string;
  user_id: string;
  date: string;
  verified_minutes: number;
  unverified_minutes: number;
  app_foreground_minutes: number;
  pages_read: number;
  sessions_count: number;
  strike_events: number;
  cure_events: number;
  streak_qualifies: boolean;
  grace_day_applied?: boolean;
}

export interface LiveWatchParticipantSummary {
  userId: string;
  username: string;
  displayName: string;
  role: 'host' | 'guest';
  verifiedMinutesInRoom: number;
  status: 'reading_calmly' | 'verifying' | 'paused' | 'completed';
  joinedAt: string;
}

export interface LiveWatchSession {
  id: string;
  room_code: string;
  title: string;
  host_user_id: string;
  guest_user_ids: string[];
  started_at: string;
  ended_at: string | null;
  target_minutes: number;
  status: 'active' | 'completed' | 'cancelled';
  host_verified_minutes: number;
  guest_verified_minutes: Record<string, number>;
  participants: LiveWatchParticipantSummary[];
}

export interface ChallengeParticipantEntry {
  userId: string;
  username: string;
  displayName: string;
  verifiedMinutes: number;
  verifiedPages: number;
  verifiedSessionsCount: number;
  avgTrustScore: number;
  joinedAt: string;
  lastVerifiedAt: string | null;
}

export interface ReadingChallenge {
  id: string;
  invite_code: string;
  title: string;
  description: string;
  creator_user_id: string;
  creator_name: string;
  metric: 'verified_minutes' | 'verified_pages';
  target_value: number;
  visibility: 'public' | 'private';
  strict_verification: boolean; // Requires Live Camera Start+End Scan + Voice Check + Distinct Page Frame
  starts_at: string;
  ends_at: string;
  created_at: string;
  participants: ChallengeParticipantEntry[];
}

export interface DuelContender {
  userId: string;
  username: string;
  displayName: string;
  verifiedMinutes: number;
  verifiedPages: number;
  verifiedSessionsCount: number;
  avgTrustScore: number;
  lastVerifiedAt: string | null;
}

export interface ReadingDuel {
  id: string;
  invite_code: string;
  title: string;
  metric: 'verified_minutes' | 'verified_pages';
  target_value: number;
  duration_hours: number;
  status: 'open' | 'active' | 'completed' | 'declined';
  challenger: DuelContender;
  opponent: DuelContender | null;
  invited_username: string | null;
  winner_user_id: string | null;
  created_at: string;
  starts_at: string | null;
  ends_at: string | null;
}

export interface ActivityFeedEvent {
  id: string;
  actorUserId: string;
  actorUsername: string;
  actorDisplayName: string;
  type:
    | 'verified_session'
    | 'challenge_created'
    | 'challenge_joined'
    | 'duel_created'
    | 'duel_accepted'
    | 'duel_won';
  summary: string;
  trustScore?: number;
  /**
   * The book this activity is about, when there is one. Sparks are earned from
   * readers of the *same* book, so the feed has to carry it.
   */
  bookId?: string | null;
  /** Spark counts (Booklit's "like" for verified activity). */
  sparkCount?: number;
  sparkedByMe?: boolean;
  /** Why this event ranks where it does (affinity wording from the feed ranker). */
  why?: string | null;
  /** 0..100 taste affinity between the actor and the viewer. */
  matchScore?: number;
  createdAt: string;
}

export interface AchievementBadge {
  id: string;
  label: string;
  description: string;
  tier: 'bronze' | 'silver' | 'gold' | 'emerald';
  unlocked: boolean;
  progressLabel: string;
}

export interface PublicReaderProfile {
  userId: string;
  username: string;
  displayName: string;
  bio: string;
  joinedAt: string;
  rankTitle: string;
  streakCount: number;
  verifiedMinutesTotal: number;
  verifiedPagesTotal: number;
  verifiedSessionsCount: number;
  avgTrustScore: number;
  duelWins: number;
  duelLosses: number;
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
  /** A "Tether" is mutual: both readers follow each other. */
  isTethered?: boolean;
  sparkCount?: number;
  /** The same weights every surface prints, so the number cannot drift. */
  honesty?: {
    score: number;
    base: number;
    strikePenalty: number;
    sampleSize: number;
  };
  strikeCount?: number;
  currentlyReading: {
    title: string;
    author: string;
    progressPct: number;
  } | null;
  badges: AchievementBadge[];
}

/** Two kinds, one shelf: a sticky is a thought you keep in sight, a note is a page. */
export type NoteKind = 'sticky' | 'note';

export const NOTE_COLORS = ['spruce', 'ochre', 'rose', 'slate'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

/** How a sticky sits on the desk: absolute place, size, ink, hand. */
export interface NoteLayout {
  /** Board coordinates on the 3000 × 2000 canvas, not screen pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Any hex the reader picks — not a preset palette. */
  tint: string;
  font: NoteFont;
  /** Slight tilt, in degrees; a scrap of paper is never perfectly straight. */
  tilt: number;
  z: number;
}

export type NoteFont = 'hand' | 'serif' | 'sans';

export const NOTE_FONT_STACKS: Record<NoteFont, string> = {
  hand: "'Caveat Variable', Caveat, 'Segoe Print', cursive",
  serif: "'Fraunces Variable', Fraunces, Georgia, serif",
  sans: "'Instrument Sans Variable', 'Instrument Sans', ui-sans-serif, sans-serif",
};

export interface ReadingNote {
  id: string;
  user_id: string;
  kind: NoteKind;
  title: string;
  body: string;
  color: NoteColor;
  /** Present once a sticky has been placed on the board. */
  layout?: NoteLayout | null;
  /** Optional anchor: a book and page the note came from. */
  book_id: string | null;
  page: number | null;
  /** Stickies sit at the top of the desk. */
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface SessionDraft {
  id: string;
  user_id: string;
  book_id: string;
  medium: ReadingMedium;
  started_at: string;
  monotonic_start_ms: number;
  start_page: number;
  start_words_on_page?: number;
  start_scan_confidence?: number;
  start_frame_signature?: string | null;
  start_scanned_live?: boolean;
  start_extracted_snippet?: string;
  background_seconds: number;
  focus_transitions: number;
  is_cure_attempt_for?: string | null;
  live_watch_room_id?: string | null;
  challenge_id?: string | null;
  duel_id?: string | null;
  ereader_start_percent?: number | null;
  ereader_checkpoint_verified?: boolean;
  ereader_attention_checks?: number;
  ereader_attention_checks_passed?: number;
  random_check_scheduled: boolean;
  random_check_completed: boolean;
  voice_check_result?: {
    result: VerificationResult;
    confidence: number;
    matchedRatio: number;
    wps: number;
    whisperMode: boolean;
    rmsVoiceDetected: boolean;
    explanation: string;
  } | null;
  comprehension_result?: {
    result: VerificationResult;
    confidence: number;
    explanation: string;
  } | null;
  updated_at: string;
}

export interface SyncQueueItem {
  id: string;
  user_id: string;
  entity:
    | 'book'
    | 'session'
    | 'verification_event'
    | 'tbr'
    | 'profile'
    | 'daily_aggregate'
    | 'note';
  operation: 'upsert' | 'delete';
  payload: unknown;
  created_at: string;
  attempts: number;
}

export const AddBookSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200),
  author: z.string().max(140).default('Unknown Author'),
  isbn: z.string().max(32).nullable().optional(),
  genre: z.array(z.enum(BOOK_GENRES)).min(1, 'Select at least one genre'),
  subgenre: z.array(z.string()).default([]),
  page_count: z.number().int().min(5).max(10000),
  word_count_estimate: z.number().int().min(200).max(5000000).optional(),
  difficulty_band: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
  ]),
  medium_default: z.enum(['physical', 'ebook', 'audio']).default('physical'),
  description: z.string().max(2000).default(''),
  cover_url: z.string().nullable().optional(),
  source: z.enum(['manual', 'OpenLibrary', 'GoogleBooks']).default('manual'),
  status: z.enum(['reading', 'finished', 'tbr', 'paused']).default('reading'),
});
