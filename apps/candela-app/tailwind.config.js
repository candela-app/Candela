/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './apps/website/frontend/src/**/*.{js,ts,jsx,tsx,mdx}',
    '../../packages/shared/src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-poppins)', 'sans-serif'],
        poppins: ['var(--font-poppins)', 'sans-serif'],
      },
      colors: {
        page: '#F5F0E1',
        brand: { DEFAULT: '#2C3E5C', hover: '#1F2D45', soft: '#EDF0F5', border: '#C3CCDA' },
        'shell-ink': '#1C2738',
        'shell-text': '#1C2738',
        'shell-muted': '#5F6470',
        'shell-border': '#E4DCC6',
        'shell-strong': '#CFC5A9',
        'shell-subtle': '#FAF8F1',
        'shell-hover': '#F3EEE0',
      },
      keyframes: {
        rotateWheel: {
          'from': { transform: 'rotate(0deg)' },
          'to': { transform: 'rotate(360deg)' },
        },
        popAnim: {
          'to': { transform: 'scale(1.7)', opacity: '0' },
        },
        shake: {
          '0%': { transform: 'translateX(0)' },
          '25%': { transform: 'translateX(-6px)' },
          '50%': { transform: 'translateX(6px)' },
          '75%': { transform: 'translateX(-6px)' },
          '100%': { transform: 'translateX(0)' },
        },
      },
      animation: {
        rotateWheel: 'rotateWheel 25s linear infinite',
        pop: 'popAnim 0.25s ease-out forwards',
        shake: 'shake 0.3s ease',
      },
    },
  },
  plugins: [],
};
