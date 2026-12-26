/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    screens: { sm: "640px", md: "768px", lg: "1024px", xl: "1280px", "2xl": "1536px", "3xl": "1920px" },
    extend: {
      colors: {
        // primary: readable teal for text/links/white-on-teal (>= 4.5:1); brand: the bright logo teal for fills and charts
        primary: { DEFAULT: "#0B7F8F", hover: "#086673" },
        brand: { DEFAULT: "#16B4C4", soft: "#D9F3F6", deep: "#0B3C5D" },
        navy: { DEFAULT: "#0B1F3A", 700: "#14315A" },
        secondary: "#0B1F3A", accent: "#EA580C",
        surface: { DEFAULT: "#EAF0F5", dark: "#0A1424" },
        card: { DEFAULT: "#FFFFFF", dark: "#0F1D31" },
      },
      borderRadius: { "2xl": "1rem" },
      boxShadow: { card: "0 1px 2px rgba(16,42,76,.04), 0 10px 28px -14px rgba(16,42,76,.16)" },
      fontFamily: { sans: ['"Inter Variable"', '"Noto Sans Arabic Variable"', "system-ui", "sans-serif"], mono: ["JetBrains Mono", "ui-monospace", "monospace"] },
    },
  },
  plugins: [],
};
