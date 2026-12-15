import type { Config } from "tailwindcss";

// Prototype palette from the project brief. Verify against TANUH's real brand assets before launch.
// Every colour is a CSS variable (app/globals.css) so the light and dark themes share one set of class names.
const v = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        teal: { deep: v("teal-deep"), DEFAULT: v("teal"), soft: v("teal-soft"), mist: v("teal-mist") },
        paper: v("paper"),
        surface: v("surface"),
        ink: { DEFAULT: v("ink"), soft: v("ink-soft"), mute: v("ink-mute"), line: v("line") },
        outcome: { m: v("outcome-m"), s: v("outcome-s"), d: v("outcome-d"), i: v("outcome-i") },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "Georgia", "serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      maxWidth: { content: "84rem", prose: "42rem" },
      boxShadow: { card: "0 1px 2px rgba(41,46,56,.05), 0 8px 24px -12px rgba(41,46,56,.12)" },
    },
  },
  plugins: [],
};

export default config;
