import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // WhatsApp teal, kept as a disciplined accent.
        brand: {
          DEFAULT: "oklch(0.56 0.088 178)",
          dark: "oklch(0.47 0.078 180)",
          strong: "oklch(0.47 0.078 180)",
          soft: "oklch(0.95 0.028 178)",
          ring: "oklch(0.56 0.088 178 / 0.35)",
        },
        // Secondary accents, used sparingly for status + categories.
        amber: { DEFAULT: "oklch(0.74 0.135 62)", soft: "oklch(0.95 0.045 70)", ink: "oklch(0.5 0.11 55)" },
        rose: { DEFAULT: "oklch(0.62 0.17 18)", soft: "oklch(0.95 0.035 20)" },
        violet: { DEFAULT: "oklch(0.58 0.12 290)", soft: "oklch(0.95 0.03 290)" },
        // Neutrals tinted toward the brand hue for subconscious cohesion.
        gray: {
          50: "oklch(0.985 0.004 190)",
          100: "oklch(0.967 0.006 190)",
          200: "oklch(0.915 0.008 190)",
          300: "oklch(0.86 0.01 192)",
          400: "oklch(0.7 0.013 196)",
          500: "oklch(0.6 0.014 200)",
          600: "oklch(0.5 0.016 201)",
          700: "oklch(0.4 0.018 203)",
          800: "oklch(0.3 0.02 205)",
          900: "oklch(0.24 0.02 206)",
        },
      },
      borderColor: {
        DEFAULT: "oklch(0.915 0.008 190)",
      },
      fontFamily: {
        sans: ["var(--font-ui)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "system-ui", "sans-serif"],
      },
      borderRadius: {
        DEFAULT: "7px",
        md: "9px",
        lg: "12px",
        xl: "18px",
      },
      boxShadow: {
        sm: "0 1px 2px oklch(0.4 0.03 200 / 0.06), 0 1px 1px oklch(0.4 0.03 200 / 0.04)",
        DEFAULT: "0 4px 14px oklch(0.4 0.03 200 / 0.07), 0 1px 4px oklch(0.4 0.03 200 / 0.05)",
        md: "0 6px 20px oklch(0.4 0.03 200 / 0.08), 0 2px 6px oklch(0.4 0.03 200 / 0.05)",
        pop: "0 18px 50px oklch(0.35 0.03 200 / 0.16)",
      },
    },
  },
  plugins: [],
} satisfies Config;
