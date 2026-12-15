import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./features/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: "#0B1B3A",
          deep: "#071329",
          muted: "#334463",
        },
        obsidian: {
          DEFAULT: "#08090C",
          card: "#101218",
          elevated: "#181B24",
          border: "#242834",
        },
        cobalt: {
          DEFAULT: "#2F53F4",
          hover: "#2040D8",
          soft: "#EEF2FF",
          border: "#C7D2FE",
        },
        canvas: {
          DEFAULT: "#FFFFFF",
          soft: "#F5F6F8",
          mist: "#ECEFF4",
          line: "#E2E6ED",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Plus Jakarta Sans", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
        display: ["var(--font-display)", "Barlow Condensed", "sans-serif"],
        editorial: ["var(--font-editorial)", "Cormorant Garamond", "Georgia", "serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        floating: "0 20px 50px -15px rgba(11, 27, 58, 0.14), 0 4px 14px -4px rgba(11, 27, 58, 0.06)",
        card: "0 1px 2px rgba(11, 27, 58, 0.04)",
      },
      letterSpacing: {
        editorial: "0.08em",
        micro: "0.14em",
      },
    },
  },
  plugins: [],
};

export default config;
