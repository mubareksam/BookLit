/**
 * Micro-feedback for touch devices. Android's WebView (and Chrome) support the
 * Vibration API; iOS ignores it, so this is always a best-effort nicety.
 */
export type HapticKind = 'light' | 'medium' | 'success' | 'warning';

const PATTERNS: Record<HapticKind, number | number[]> = {
  light: 8,
  medium: 18,
  success: [12, 40, 18],
  warning: [24, 60, 24],
};

export function haptic(kind: HapticKind = 'light'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    /* unsupported — never throw from a nicety */
  }
}
