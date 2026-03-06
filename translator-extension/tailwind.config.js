/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './popup/**/*.{html,js}',
    './content/**/*.{html,js}',
  ],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#4f46e5',
          hover: '#4338ca',
          light: 'rgba(79, 70, 229, 0.1)',
        },
      },
      animation: {
        'spin-slow': 'spin 1s linear infinite',
        'pulse-slow': 'pulse-opacity 1.5s ease-in-out infinite',
      },
      keyframes: {
        'pulse-opacity': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.6' },
        },
      },
    },
  },
  plugins: [],
};
