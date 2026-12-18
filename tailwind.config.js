/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}", "./lib/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#17211c",
        line: "#e4ddd2",
        copper: "#a65a2a",
        spruce: {
          DEFAULT: "#0f4c3a",
          dark: "#0b3a2c",
          soft: "#e7f3ee",
        },
        brand: {
          50: "#e7f3ee",
          100: "#d3e8df",
          500: "#1f6b54",
          600: "#0f4c3a",
          700: "#0b3a2c",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "Segoe UI", "sans-serif"],
      },
    },
  },
  plugins: [],
};
