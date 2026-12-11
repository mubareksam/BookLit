'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Moon, Sun, Eye, FileText, MonitorSmartphone } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import {
  applyThemePreference,
  readStoredTheme,
  resolveTheme,
  storeThemePreference,
  THEME_EVENT,
  THEME_OPTIONS,
  ThemePreference,
  ResolvedTheme,
} from '@/lib/theme';

const ICONS: Record<Exclude<ThemePreference, 'system'>, React.ComponentType<{ className?: string }>> = {
  light: Sun,
  dark: Moon,
  sepia: Eye,
  eink: FileText,
};

/**
 * Theme switch with a real menu.
 *
 * Cycling through four modes with one button hides the two that matter most for
 * long reading (eye-care and e-ink), so the button opens a small picker that
 * shows each palette as it actually looks. The choice persists on the profile,
 * so it follows the reader to every device.
 */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { user, updateProfile } = useBooklit();
  const profilePref = (user?.settings_json.themePreference ?? null) as ThemePreference | null;
  const [pref, setPref] = useState<ThemePreference>(profilePref ?? 'system');
  const [resolved, setResolved] = useState<ResolvedTheme>('light');
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const next = profilePref ?? readStoredTheme();
    setPref(next);
    setResolved(resolveTheme(next));
  }, [profilePref]);

  useEffect(() => {
    if (pref !== 'system') {
      setResolved(resolveTheme(pref));
      return undefined;
    }
    setResolved(resolveTheme('system'));
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      setResolved(resolveTheme('system'));
      applyThemePreference('system');
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [pref]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = async (next: ThemePreference) => {
    setPref(next);
    setResolved(resolveTheme(next));
    applyThemePreference(next);
    storeThemePreference(next);
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: next }));
    setOpen(false);
    if (user) await updateProfile({ settingsPatch: { themePreference: next } });
  };

  const Icon = pref === 'system' ? MonitorSmartphone : ICONS[pref as Exclude<ThemePreference, 'system'>];
  const label =
    pref === 'system'
      ? 'Follow the room'
      : THEME_OPTIONS.find((option) => option.id === pref)?.label ?? 'Warm Paper';

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Appearance: ${label}. Open the theme picker.`}
        title={label}
        className={
          compact
            ? 'p-2 rounded-[4px] card-paper text-ink-soft hover:text-ink transition-colors'
            : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] card-paper text-xs font-medium text-ink-soft hover:text-ink transition-colors'
        }
      >
        <Icon className="w-4 h-4" />
        {!compact && <span className="max-w-[9rem] truncate">{label}</span>}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Appearance"
          className="absolute right-0 z-[80] mt-2 w-64 card-paper-lift p-2 anim-rise"
        >
          <p className="px-2 pt-1 pb-2 text-[10px] uppercase tracking-[0.16em] text-ink-mute">
            Appearance
          </p>
          {THEME_OPTIONS.map((option) => {
            const OptionIcon = ICONS[option.id];
            const active = pref === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => void choose(option.id)}
                className={`w-full flex items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors ${
                  active ? 'bg-[color:var(--accent-soft)]' : 'hover:bg-[color:var(--surface-2)]'
                }`}
              >
                <span
                  aria-hidden
                  className="h-6 w-6 rounded-md border border-[color:var(--line-strong)] shrink-0 grid place-items-center"
                  style={{ backgroundColor: option.swatch[0] }}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: option.swatch[1] }}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[12px] font-semibold">
                    <OptionIcon className="w-3 h-3" />
                    {option.label}
                  </span>
                  <span className="block text-[10px] text-ink-mute truncate">{option.blurb}</span>
                </span>
                {active && <span className="text-[10px] text-[color:var(--accent)]">now</span>}
              </button>
            );
          })}
          <button
            type="button"
            role="menuitemradio"
            aria-checked={pref === 'system'}
            onClick={() => void choose('system')}
            className={`mt-1 w-full flex items-center gap-2 rounded-lg px-2 py-2 text-left text-[12px] transition-colors ${
              pref === 'system'
                ? 'bg-[color:var(--accent-soft)] font-semibold'
                : 'hover:bg-[color:var(--surface-2)]'
            }`}
          >
            <MonitorSmartphone className="w-3.5 h-3.5" />
            Follow the room
            <span className="ml-auto text-[10px] text-ink-mute">system</span>
          </button>
          <p className="px-2 pt-2 pb-1 text-[10px] text-ink-mute leading-relaxed">
            Paper / E-Ink removes shadows and motion for e-readers. It is the default on e-ink
            devices.
          </p>
        </div>
      )}
    </div>
  );
}
