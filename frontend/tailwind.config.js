/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        sadak: {
          // Brand (was green #15803D family) — never used for a status
          brand: '#C2410C',
          'brand-dark': '#111111',
          ink: '#111111',
          bg: '#FAFAF8',
          border: '#E4E2DD',
          'brand-tint': '#F4ECE6',
          'brand-tint-2': '#E4D9CE',
          accent: '#E8590C', // logo dot / highlights only
          muted: '#4B5563',
          // Status colors — must stay independent of brand tokens
          // Open red / In progress yellow / Fixed green (map pins, badges, legend, filters)
          'status-open': '#B42318',
          'status-progress': '#E0A100',
          'status-fixed': '#15803D',
          // Severity colors — Minor grey, Serious dark amber, Dangerous dark red
          // These are for text; pair with sadak-sev-*-bg for backgrounds
          'sev-dangerous': '#8A1C12',
          'sev-dangerous-bg': '#FEF2F2',
          'sev-dangerous-border': '#FECACA',
          'sev-serious': '#7A5200',
          'sev-serious-bg': '#FFFBEB',
          'sev-serious-border': '#FDE68A',
          'sev-minor': '#4B5563',
          'sev-minor-bg': '#F9FAFB',
          'sev-minor-border': '#E5E7EB',
          // Aliases — legacy token names still used in wizard components
          green: '#C2410C',
          'dark-green': '#9A3412',
          card: '#E4E2DD',
          text: '#111111',
        },
      },
    },
  },
  plugins: [],
}
