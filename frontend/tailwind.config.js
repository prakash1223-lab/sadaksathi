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
          page:          'var(--color-page)',
          card:          'var(--color-card)',
          tint:          'var(--color-tint)',
          'tint-2':      'var(--color-tint-2)',
          border:        'var(--color-border)',
          text:          'var(--color-text)',
          muted:         'var(--color-text-muted)',
          brand:         'var(--color-brand)',
          'brand-dark':  'var(--color-brand-dark)',
          'brand-hover': 'var(--color-brand-hover)',
          accent:        'var(--color-accent)',
          ink:           'var(--color-text)',
          bg:            'var(--color-page)',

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
