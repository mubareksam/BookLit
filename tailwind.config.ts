import type { Config } from 'tailwindcss';

/**
 * Booklit design tokens — "Folio".
 *
 * Brand rule: three colours, no more.
 *   1. CHALK  — cool, slightly blue paper for surfaces and page backgrounds.
 *   2. INK    — blue-black graphite for type, borders and dark surfaces.
 *   3. PETROL — one deep blue-green accent for the single action on a page.
 * BRASS is the fourth, and it only ever means one thing: this was verified.
 * Amber / rose remain signal colours (warnings, destructive) and never decorate.
 *
 * Because every screen speaks in `zinc` (paper/ink) and `emerald` (the accent),
 * remapping those two ramps re-skins the whole product without touching layout
 * code — and every native client is expected to hold the same hexes (see
 * `scripts/verify-design.ts`).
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
        // CHALK → INK (replaces Tailwind's cold zinc ramp with a cooler one)
        zinc: {
          50: '#F3EFE6',
          100: '#E9E3D6',
          200: '#DBD3C3',
          300: '#C2B7A2',
          400: '#9AA0A9',
          500: '#7C828C',
          600: '#5A616B',
          700: '#4C525B',
          800: '#232932',
          900: '#15181D',
          950: '#0F1216',
        },
        // BRASS (replaces the default emerald ramp): the verified colour.
        emerald: {
          50: '#F7EFD9',
          100: '#F0E3C6',
          200: '#E3CE9C',
          300: '#D2B472',
          400: '#C09A46',
          500: '#B0822E',
          600: '#A97C26',
          700: '#8A641D',
          800: '#6B4D16',
          900: '#4A350F',
          950: '#2A1E08',
        },
        // Named aliases used by the components.
        paper: {
          DEFAULT: '#F3EFE6',
          deep: '#E9E3D6',
          rule: '#DBD3C3',
        },
        ink: {
          DEFAULT: '#15181D',
          soft: '#4C525B',
          mute: '#7C828C',
        },
        petrol: {
          DEFAULT: '#1E4E63',
          deep: '#143845',
          soft: '#DCE9EE',
        },
        brass: {
          DEFAULT: '#A97C26',
          soft: '#F0E3C6',
          deep: '#6B4D16',
        },
        // Semantic only — never decorative.
        signal: {
          warn: '#A8741E',
          danger: '#9A3B2E',
        },
      },
      borderRadius: {
        card: '0.6rem',
      },
      boxShadow: {
        // A folio sheet on a desk: soft blur + crisp lower edge.
        paper: '0 1px 2px rgba(21, 24, 29, 0.05), 0 10px 24px -20px rgba(21, 24, 29, 0.4)',
        'paper-lift': '0 2px 4px rgba(21, 24, 29, 0.06), 0 18px 40px -26px rgba(21, 24, 29, 0.45)',
        stamp: '1px 2px 0 rgba(21, 24, 29, 0.18)',
      },
      backgroundImage: {
        'paper-grain':
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='0.42'/%3E%3C/svg%3E\")",
        'rule-lines':
          'repeating-linear-gradient(to bottom, transparent 0 27px, rgba(21, 24, 29, 0.06) 27px 28px)',
      },
      keyframes: {
        'toast-in': {
          from: { opacity: '0', transform: 'translateY(10px) rotate(-1deg) scale(0.98)' },
          to: { opacity: '1', transform: 'translateY(0) rotate(-1deg) scale(1)' },
        },
        'draw-underline': {
          from: { 'background-size': '0% 100%' },
          to: { 'background-size': '100% 100%' },
        },
        'page-in': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'toast-in': 'toast-in 200ms cubic-bezier(0.22, 1, 0.36, 1)',
        'draw-underline': 'draw-underline 600ms ease-out forwards',
        'page-in': 'page-in 240ms ease-out',
      },
    },
  },
  plugins: [],
};

export default config;
