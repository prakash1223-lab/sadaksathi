/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fef3f2',
          100: '#fde8e7',
          500: '#e53e3e',
          600: '#c53030',
          700: '#9b2c2c',
        },
        sadak: {
          bg: '#F7F6F1',
          card: '#E5E3DA',
          text: '#17231C',
          muted: '#4B5563',
          green: '#15803D',
          'dark-green': '#14532D',
          marigold: '#E0A100',
        }
      }
    },
  },
  plugins: [],
}
