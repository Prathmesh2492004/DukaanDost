/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#ecf7f1", 100: "#d2ecdd", 500: "#239060", 600: "#1f7a4d", 700: "#165c3a",
        },
      },
    },
  },
  plugins: [],
};
