import type { Config } from 'tailwindcss';

/**
 * Booklit design tokens — "The Reading Ledger".
 *
 * Three materials: PAPER (the desk), INK (type and rules), SPRUCE (the one
 * action colour). Signal inks are reserved for state. Every colour points at a
 * CSS variable so light, dark, sepia and e-ink are one design in four
 * temperatures.
 *
 * The `zinc` and `emerald` ramps are re-pointed at those variables rather than
 * at fixed hex values: the views already speak in those two ramps, and this is
 * what lets a screen written last year follow tonight's palette in every theme
 * instead of freezing in light mode.
 */
const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Instrument Sans Variable"',
          '"Instrument Sans"',
          'ui-sans-serif',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
        serif: ['"Fraunces Variable"', 'Fraunces', 'Charter', 'Georgia', 'serif'],
        display: ['"Fraunces Variable"', 'Fraunces', 'Charter', 'Georgia', 'serif'],
        hand: ['"Caveat Variable"', 'Caveat', '"Segoe Print"', '"Bradley Hand"', 'cursive'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      colors: {
        zinc: {
          50: 'var(--z-50)',
          100: 'var(--z-100)',
          200: 'var(--z-200)',
          300: 'var(--z-300)',
          400: 'var(--z-400)',
          500: 'var(--z-500)',
          600: 'var(--z-600)',
          700: 'var(--z-700)',
          800: 'var(--z-800)',
          900: 'var(--z-900)',
          950: 'var(--z-950)',
        },
        emerald: {
          50: 'var(--e-50)',
          100: 'var(--e-100)',
          200: 'var(--e-200)',
          300: 'var(--e-300)',
          400: 'var(--e-400)',
          500: 'var(--e-500)',
          600: 'var(--e-600)',
          700: 'var(--e-700)',
          800: 'var(--e-800)',
          900: 'var(--e-900)',
          950: 'var(--e-950)',
        },
        paper: {
          DEFAULT: 'var(--paper)',
          deep: 'var(--sheet-2)',
          rule: 'var(--rule)',
          sheet: 'var(--sheet)',
        },
        ink: {
          DEFAULT: 'var(--ink)',
          soft: 'var(--ink-soft)',
          mute: 'var(--ink-mute)',
        },
        spruce: {
          DEFAULT: 'var(--accent)',
          deep: 'var(--accent-deep)',
          soft: 'var(--accent-soft)',
        },
        signal: {
          warn: 'var(--warn)',
          danger: 'var(--danger)',
        },
      },
      borderRadius: {
        card: '6px',
      },
      boxShadow: {
        // Hard, offset, and small: a sheet on a desk, not a cloud under it.
        paper: '2px 2px 0 rgba(25, 21, 16, 0.07)',
        'paper-lift': '3px 3px 0 rgba(25, 21, 16, 0.1)',
        stamp: '1px 2px 0 rgba(25, 21, 16, 0.18)',
      },
      backgroundImage: {
        'rule-lines':
          'repeating-linear-gradient(to bottom, transparent 0 27px, color-mix(in srgb, var(--ink) 7%, transparent) 27px 28px)',
      },
      keyframes: {
        'toast-in': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'page-in': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'toast-in': 'toast-in 180ms ease-out',
        'page-in': 'page-in 220ms ease-out',
      },
    },
  },
  plugins: [],
};

export default config;
