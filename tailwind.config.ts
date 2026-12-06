import type { Config } from 'tailwindcss';

/**
 * Booklit design tokens — "Paper & Ink".
 *
 * Brand rule: three colours, no more.
 *   1. PAPER  — warm linen for surfaces and page backgrounds.
 *   2. INK    — warm graphite for type, borders and dark surfaces.
 *   3. SPRUCE — a single deep evergreen accent for actions and verification.
 * Amber / rose are reserved for state (warnings, destructive) and never used
 * decoratively. Gradients are limited to book spines and the wordmark.
 *
 * Because every screen already speaks in `zinc` and `emerald`, remapping those
 * two ramps re-skins the whole product without touching layout code.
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
        // PAPER → INK (replaces Tailwind's cold zinc ramp)
        zinc: {
          50: '#FBF7EF',
          100: '#F5EFE3',
          200: '#E7DECE',
          300: '#D6CAB6',
          400: '#A2957F',
          500: '#7A6F60',
          600: '#5B5347',
          700: '#413A31',
          800: '#2A251E',
          900: '#1B1712',
          950: '#12100C',
        },
        // SPRUCE (replaces the default emerald ramp)
        emerald: {
          50: '#EEF5F1',
          100: '#D7E8E0',
          200: '#B2D3C6',
          300: '#88B9A6',
          400: '#5C9C85',
          500: '#3F846E',
          600: '#2F6B57',
          700: '#265744',
          800: '#1F4637',
          900: '#1A3A2E',
          950: '#0E221A',
        },
        // Named aliases used by the new components.
        paper: {
          DEFAULT: '#FBF7EF',
          deep: '#F2EADC',
          rule: '#E3D8C6',
        },
        ink: {
          DEFAULT: '#1B1712',
          soft: '#5B5347',
          mute: '#8A7F6E',
        },
        spruce: {
          DEFAULT: '#2F6B57',
          deep: '#204738',
          soft: '#D7E8E0',
        },
        // Semantic only — never decorative.
        signal: {
          warn: '#B4761F',
          danger: '#A33A2A',
        },
      },
      borderRadius: {
        card: '1rem',
      },
      boxShadow: {
        // A sheet of paper resting on a desk: soft blur + crisp lower edge.
        paper: '0 1px 2px rgba(27, 23, 18, 0.05), 0 10px 24px -18px rgba(27, 23, 18, 0.45)',
        'paper-lift': '0 2px 4px rgba(27, 23, 18, 0.06), 0 18px 40px -24px rgba(27, 23, 18, 0.5)',
        stamp: '1px 2px 0 rgba(27, 23, 18, 0.18)',
      },
      backgroundImage: {
        'paper-grain':
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='0.42'/%3E%3C/svg%3E\")",
        'rule-lines':
          'repeating-linear-gradient(to bottom, transparent 0 27px, rgba(27, 23, 18, 0.06) 27px 28px)',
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
