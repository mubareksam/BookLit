'use client';

/**
 * Four ways to look at paper, and one that follows the room.
 *
 *   light  — Warm Paper: cream stock, ink text, the default.
 *   dark   — Night Reading: ink-charcoal stock, warm amber text, low blue light.
 *   sepia  — Eye-Care: lower contrast, warmer amber, for long sessions.
 *   eink   — Paper / E-Ink: no shadows, no gradients, 1px rules, hierarchy from
 *            space and type. First class, not a fallback.
 *
 * A preference is stored, not a resolved colour, so `system` keeps working.
 */
export type ThemePreference = 'system' | 'light' | 'dark' | 'sepia' | 'eink';
export type ResolvedTheme = 'light' | 'dark' | 'sepia' | 'eink';

export const THEME_STORAGE_KEY = 'booklit_theme';
export const THEME_EVENT = 'booklit-theme-change';

export const THEME_OPTIONS: {
  id: Exclude<ThemePreference, 'system'>;
  label: string;
  blurb: string;
  swatch: [string, string, string];
}[] = [
  {
    id: 'light',
    label: 'Warm Paper',
    blurb: 'Cream stock, ink text',
    swatch: ['#FBF7EF', '#1B1712', '#2F6B57'],
  },
  {
    id: 'dark',
    label: 'Night Reading',
    blurb: 'Ink charcoal, warm amber',
    swatch: ['#12100C', '#F2EBDC', '#74BCA1'],
  },
  {
    id: 'sepia',
    label: 'Eye-Care',
    blurb: 'Low contrast amber, long sessions',
    swatch: ['#F2E4CB', '#3B2E1F', '#7A5A2A'],
  },
  {
    id: 'eink',
    label: 'Paper / E-Ink',
    blurb: 'No shadows, rules only',
    swatch: ['#F4F4F1', '#14140F', '#14140F'],
  },
];

export function isThemePreference(value: unknown): value is ThemePreference {
  return (
    value === 'system' ||
    value === 'light' ||
    value === 'dark' ||
    value === 'sepia' ||
    value === 'eink'
  );
}

export function readStoredTheme(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

export function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** E-ink screens are monochrome and slow to repaint: that is the one default
 *  worth detecting, and only as a hint (the reader can always choose). */
export function looksLikeEinkDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /kindle|kobo|eink|e-ink|onyx|boox|remarkable/i.test(ua);
}

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'sepia' || pref === 'eink' || pref === 'dark' || pref === 'light') return pref;
  return systemPrefersDark() ? 'dark' : 'light';
}

export function applyThemePreference(pref: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveTheme(pref);
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.classList.toggle('eye-care', resolved === 'sepia');
  root.classList.toggle('eink', resolved === 'eink');
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved === 'dark' ? 'dark' : 'light';

  const colors: Record<ResolvedTheme, string> = {
    light: '#F4EFE2',
    dark: '#12100B',
    sepia: '#EDE0C4',
    eink: '#F4F4F0',
  };
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', colors[resolved]);
}

export function storeThemePreference(pref: ThemePreference): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // Storage can be blocked in private mode — the visual theme still applies.
  }
  applyThemePreference(pref);
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: pref }));
}

/** Quick toggle keeps the two everyday choices; the picker holds all four. */
export function nextThemePreference(current: ThemePreference): ThemePreference {
  const order: ThemePreference[] = ['light', 'dark', 'sepia', 'eink', 'system'];
  const index = order.indexOf(current);
  return order[(index + 1) % order.length];
}

/** Inline script that paints the right theme before hydration (no flash). */
export const THEME_BOOTSTRAP_SCRIPT = `(function(){try{var s=localStorage.getItem('${THEME_STORAGE_KEY}')||'system';var d=s==='dark'||(s==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;if(d){r.classList.add('dark');}if(s==='sepia'){r.classList.add('eye-care');}if(s==='eink'){r.classList.add('eink');}r.dataset.theme=d?'dark':(s==='sepia'||s==='eink'?s:'light');r.style.colorScheme=d?'dark':'light';}catch(e){}})();`;
