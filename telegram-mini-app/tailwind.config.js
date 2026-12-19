/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        hulu: {
          gold: "#D4AF37",
          bg: "#0B0F17",
          surface: "#121826",
        },
      },
    },
  },
  plugins: [],
};
