/** @type {import('tailwindcss').Config} */
const palette = require('tailwindcss/colors');

/**
 * Colour lives in two layers.
 *
 * PRIMITIVES — Tailwind's palette — are read here and nowhere else. A component
 * never names a hue (`amber-600`, `slate-50`): PRODUCT.md, "Style new surfaces
 * from the tokens". Raw hues in components are how onboarding and the dashboard
 * drifted apart the first time, and how one "success" came out as two greens.
 *
 * SEMANTIC SCALES — what components use — name the job a colour does:
 *   success      delivered, paid, released, confirmed            (emerald)
 *   warning      pending, declared, held — waiting on someone    (amber)
 *   alert        reversed, refused, high priority — a warning
 *                that has already cost something                 (orange)
 *   destructive  failed, rejected, errors                        (red)
 *   info         processing, in-transit, neutral notices         (sky)
 *   gold         value — ratings, money highlights               (brand gold)
 *   tag-*        CATEGORIES, not states: which status, which
 *                ticket type, which role. Hue is the label, so
 *                these keep their names; use them only in a
 *                category map, never to say "good" or "bad".
 *
 * Each scale carries the full 50–950 ramp so light/dark pairs (`-700` text on
 * `-50`, `dark:-400` on `dark:-950`) keep working. Retune a role here and every
 * screen follows. Neutrals are not a scale at all: use the theme tokens
 * (`muted`, `muted-foreground`, `border`, `input`, `foreground`).
 */
const ramp = (hues) => {
  const { DEFAULT: _ignored, ...steps } = hues;
  return steps;
};

module.exports = {
  darkMode: ["class"],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Sora"', '"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        numeric: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          ...ramp(palette.red),
          DEFAULT: "hsl(var(--destructive) / <alpha-value>)",
          foreground: "hsl(var(--destructive-foreground) / <alpha-value>)",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        success: {
          ...ramp(palette.emerald),
          DEFAULT: "hsl(var(--success) / <alpha-value>)",
          foreground: "hsl(var(--success-foreground) / <alpha-value>)",
        },
        warning: {
          ...ramp(palette.amber),
          DEFAULT: "hsl(var(--warning) / <alpha-value>)",
        },
        alert: {
          ...ramp(palette.orange),
          DEFAULT: palette.orange[600],
        },
        // Category hues — see the header comment. Never a state colour.
        tag: {
          blue: ramp(palette.blue),
          indigo: ramp(palette.indigo),
          violet: ramp(palette.violet),
          purple: ramp(palette.purple),
          cyan: ramp(palette.cyan),
          teal: ramp(palette.teal),
          pink: ramp(palette.pink),
          rose: ramp(palette.rose),
          orange: ramp(palette.orange),
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        // Brand ramp — cobalt centered on #2563EB. Use for gradients, tints and
        // large decorative fills; the semantic `primary` above owns AA-critical text.
        brand: {
          50: "#eff4ff",
          100: "#dbe6fe",
          200: "#bfd3fe",
          300: "#93b4fd",
          400: "#608efa",
          500: "#2563eb",
          600: "#1d4ed8",
          700: "#1e40af",
          800: "#1e3a8a",
          900: "#1c336f",
          950: "#101f45",
          DEFAULT: "#2563eb",
        },
        // Gold — value, attention, positive money highlights.
        gold: {
          50: "#fef6e7",
          100: "#fce9bf",
          200: "#f8d78a",
          // 300 and 800 were referenced (`dark:text-gold-300`, `text-gold-800`)
          // but never defined, so those classes generated nothing. 800–950
          // continue the 600→700 darkening at the same hue.
          300: "#f6c765",
          400: "#f4b740",
          500: "#eaa916",
          600: "#c6870f",
          700: "#9a6a0e",
          800: "#76510c",
          900: "#583c0a",
          950: "#312105",
          DEFAULT: "#f4b740",
        },
        // Signal sky — logistics / in-transit accents, held distinct from the
        // cobalt primary so an "in-transit" tile never reads as a primary tile.
        // (Was a hand-copied five-step subset of sky; now the whole ramp, same values.)
        info: ramp(palette.sky),
      },
      borderRadius: {
        "2xl": "calc(var(--radius) + 8px)",
        xl: "calc(var(--radius) + 4px)",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        xs: "calc(var(--radius) - 6px)",
      },
      boxShadow: {
        xs: "0 1px 2px 0 rgb(15 23 42 / 0.06)",
        sm: "0 1px 2px 0 rgb(15 23 42 / 0.06), 0 1px 3px 0 rgb(15 23 42 / 0.05)",
        DEFAULT: "0 1px 3px 0 rgb(15 23 42 / 0.08), 0 1px 2px -1px rgb(15 23 42 / 0.06)",
        md: "0 4px 8px -2px rgb(15 23 42 / 0.10), 0 2px 4px -2px rgb(15 23 42 / 0.06)",
        lg: "0 12px 24px -8px rgb(15 23 42 / 0.14), 0 4px 8px -4px rgb(15 23 42 / 0.08)",
        xl: "0 24px 48px -12px rgb(15 23 42 / 0.20), 0 8px 16px -8px rgb(15 23 42 / 0.10)",
        // Cobalt lift for the primary action / FAB / hero metric.
        brand: "0 12px 28px -10px rgb(37 99 235 / 0.50), 0 4px 10px -6px rgb(37 99 235 / 0.40)",
        "brand-sm": "0 6px 16px -8px rgb(37 99 235 / 0.45)",
      },
      backgroundImage: {
        "brand-gradient": "linear-gradient(135deg, hsl(222 84% 50%) 0%, hsl(224 76% 34%) 100%)",
        "brand-sheen": "radial-gradient(120% 120% at 100% 0%, rgb(96 142 250 / 0.30) 0%, transparent 55%)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "caret-blink": {
          "0%,70%,100%": { opacity: "1" },
          "20%,50%": { opacity: "0" },
        },
        rise: {
          from: { opacity: "0", transform: "translateY(14px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        pop: {
          "0%": { transform: "scale(0.96)", opacity: "0.6" },
          "60%": { transform: "scale(1.02)" },
          "100%": { transform: "scale(1)", opacity: "1" },
        },
        shimmer: {
          "100%": { transform: "translateX(100%)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "caret-blink": "caret-blink 1.25s ease-out infinite",
        rise: "rise 0.5s cubic-bezier(0.16,1,0.3,1) both",
        pop: "pop 0.28s cubic-bezier(0.16,1,0.3,1) both",
        shimmer: "shimmer 1.6s infinite",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
}
