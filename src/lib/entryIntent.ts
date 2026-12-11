/**
 * The four ways a link can open Booklit.
 *
 * The server-rendered hero and the PWA shortcuts point at these parameters, so
 * they must actually do something: a button that promises "look around first"
 * and then shows a sign-up card is worse than no button. Kept as a pure parser
 * so the behaviour is testable without a browser.
 */
export interface EntryIntent {
  /** `?guest=1` — open a device-local shelf without an account. */
  guest: boolean;
  /** `?signup=1` — put the create-account form in front of the reader. */
  signup: boolean;
  /** `?action=start-session` — the PWA shortcut. */
  startSession: boolean;
  /** `?view=tbr` — the PWA shortcut. */
  openTbr: boolean;
}

export function parseEntryIntent(search: string | null | undefined): EntryIntent {
  const params = new URLSearchParams(search ?? '');
  const is = (value: string | null) => value === '1' || value === 'true';
  return {
    guest: is(params.get('guest')),
    signup: is(params.get('signup')),
    startSession: params.get('action') === 'start-session',
    openTbr: params.get('view') === 'tbr',
  };
}
