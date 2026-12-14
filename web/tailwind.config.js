/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Màu lấy từ biến CSS để đổi được chủ đề trong app (src/lib/theme.ts)
        doi: { red: 'rgb(var(--c-red) / <alpha-value>)', navy: 'rgb(var(--c-navy) / <alpha-value>)', gold: 'rgb(var(--c-gold) / <alpha-value>)', sky: 'rgb(var(--c-sky) / <alpha-value>)', green: 'rgb(var(--c-green) / <alpha-value>)' },
      },
      fontFamily: { sans: ['"Be Vietnam Pro"', 'system-ui', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
};
