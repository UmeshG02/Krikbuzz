/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './features/**/*.{ts,tsx}',
    './hooks/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--bg-main)',
        surface: 'var(--bg-secondary)',
        card: 'var(--bg-card)',
        line: 'var(--border-color)',
        ink: 'var(--text-main)',
        muted: 'var(--text-muted)',
        brand: {
          DEFAULT: '#10B981',
          sky: '#38BDF8',
        },
        live: '#EF4444',
        wicket: '#F43F5E',
        boundary: '#F59E0B',
        six: '#8B5CF6',
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        display: ['var(--font-barlow-condensed)', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.125rem',
      },
    },
  },
  plugins: [],
};
