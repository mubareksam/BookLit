/**
 * Local-first guest identity.
 *
 * Booklit exists to build a reading habit, so the habit tools — logging time,
 * adding books, keeping a TBR — must work before anyone hands over an email.
 * A guest is a real row in the local database with a reserved id: every Dexie
 * query, view and session flow that takes a `user_id` works unchanged.
 *
 * What a guest cannot do is anything that needs other people: the feed, the
 * arena, streaks (which are server-verified) and online book search. Those ask
 * for an account, and when the guest makes one, `claimGuestShelf` moves the
 * whole local shelf onto the account and syncs it up.
 */

import { UserProfile } from '@/lib/types';

export const GUEST_USER_ID = 'local-guest';
export const GUEST_FLAG_KEY = 'booklit_guest_mode';

export function isGuestUserId(userId: string | null | undefined): boolean {
  return userId === GUEST_USER_ID;
}

export function createGuestUser(): UserProfile {
  return {
    id: GUEST_USER_ID,
    username: 'guest',
    email: '',
    display_name: 'Guest reader',
    bio: 'Reading on this device, no account yet.',
    profile_visibility: 'private',
    auth_provider: 'email_password',
    timezone:
      typeof Intl !== 'undefined'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
        : 'UTC',
    created_at: new Date().toISOString(),
    reading_goal_type: 'minutes_day',
    reading_goal_target: 20,
    preferred_genres: [],
    strike_count: 0,
    streak_count: 0,
    last_verified_session_at: null,
    settings_json: {
      comprehensionOptIn: false,
      challengeMode: false,
      retainAudioForDebug: false,
      whisperModeDefault: false,
      analyticsConsent: false,
      notificationsPromptedAfterFirstSession: false,
      notificationsEnabled: false,
      cameraExplainerSeen: false,
      micExplainerSeen: false,
      streakInsuranceAvailable: false,
      streakInsuranceLastUsedMonth: null,
      themePreference: 'system',
      reminderWindows: [],
    },
  };
}
