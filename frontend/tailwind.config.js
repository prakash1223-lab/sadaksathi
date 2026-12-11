/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        sadak: {
          // ── Semantic tokens backed by CSS variables ──
          // These adapt automatically between light and dark mode.
          page:          'rgb(var(--color-page-rgb) / <alpha-value>)',
          card:          'rgb(var(--color-card-rgb) / <alpha-value>)',
          tint:          'rgb(var(--color-tint-rgb) / <alpha-value>)',
          'tint-2':      'rgb(var(--color-tint-2-rgb) / <alpha-value>)',
          border:        'rgb(var(--color-border-rgb) / <alpha-value>)',
          text:          'rgb(var(--color-text-rgb) / <alpha-value>)',
          muted:         'rgb(var(--color-text-muted-rgb) / <alpha-value>)',
          brand:         'rgb(var(--color-brand-rgb) / <alpha-value>)',
          'brand-dark':  'rgb(var(--color-brand-dark-rgb) / <alpha-value>)',
          'brand-hover': 'rgb(var(--color-brand-hover-rgb) / <alpha-value>)',
          accent:        'rgb(var(--color-accent-rgb) / <alpha-value>)',
          ink:           'rgb(var(--color-text-rgb) / <alpha-value>)',
          bg:            'rgb(var(--color-page-rgb) / <alpha-value>)',
          'brand-tint':   'rgb(var(--color-tint-rgb) / <alpha-value>)',
          'brand-tint-2': 'rgb(var(--color-tint-2-rgb) / <alpha-value>)',
          green:          '#C2410C',
          'dark-green':   '#9A3412',

          // ── Static brand colors (do NOT vary with mode) ──
          'brand-orange': '#C2410C',

          // ── Status colors (now CSS-variable backed for dark badge support) ──
          'status-open':     'var(--color-status-open)',
          'status-progress': 'var(--color-status-progress)',
          'status-fixed':    'var(--color-status-fixed)',

          // ── Severity (light-only semantics, rarely in dark) ──
          'sev-dangerous':        'var(--color-sev-dangerous)',
          'sev-dangerous-bg':     'var(--color-sev-dangerous-bg)',
          'sev-dangerous-border': 'var(--color-sev-dangerous-border)',
          'sev-serious':          'var(--color-sev-serious)',
          'sev-serious-bg':       'var(--color-sev-serious-bg)',
          'sev-serious-border':   'var(--color-sev-serious-border)',
          'sev-minor':            'var(--color-sev-minor)',
          'sev-minor-bg':         'var(--color-sev-minor-bg)',
          'sev-minor-border':     'var(--color-sev-minor-border)',

          // ── Static chip/skeleton background (never changes between modes) ──
          chip: '#E4E2DD',
        },
      },
    },
  },
  plugins: [],
}
