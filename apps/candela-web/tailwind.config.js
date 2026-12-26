/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-poppins)', 'sans-serif'],
      },
      // Same values as apps/candela-app/tailwind.config.js.
      colors: {
        page: '#F4F7FC',
        'shell-text': '#111827',
        'shell-muted': '#6B7280',
        'shell-border': '#E5E7EB',
        'shell-blue': '#2563EB',
      },
    },
  },
  plugins: [],
};
