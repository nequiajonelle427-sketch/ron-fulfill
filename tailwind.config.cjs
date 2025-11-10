module.exports = {
  darkMode: "class",
  content: [
    "./src/**/*.{ts,tsx,html}",
    "./src/popup/index.html"
  ],
  theme: {
    extend: {
      colors: {
        surface: {
          100: "#111217",
          200: "#1a1b21",
          300: "#23252d"
        },
        accent: {
          400: "#5dd1ff",
          500: "#25b6ff"
        }
      }
    }
  },
  plugins: []
};
