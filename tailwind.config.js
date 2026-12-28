/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  // hover: variants only apply where a precise pointer can hover, so taps never leave a stuck hover state
  future: {
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      colors: {
        // Brand anchors via CSS vars (alpha-capable)
        ink: 'rgb(var(--ink-rgb) / <alpha-value>)',
        parchment: 'rgb(var(--parchment-rgb) / <alpha-value>)',
        midnight: 'rgb(var(--midnight-rgb) / <alpha-value>)',
        ledger: 'rgb(var(--ledger-rgb) / <alpha-value>)',
        body: 'rgb(var(--body-rgb) / <alpha-value>)',
        sage: {
          DEFAULT: 'rgb(var(--sage-rgb) / <alpha-value>)',
          deep: 'rgb(var(--sage-deep-rgb) / <alpha-value>)',
          wash: 'rgb(var(--sage-wash-rgb) / <alpha-value>)',
        },
        slate: 'rgb(var(--slate-rgb) / <alpha-value>)',
        danger: 'rgb(var(--danger-rgb) / <alpha-value>)',
        paper: 'rgb(var(--paper-rgb) / <alpha-value>)',
        porcelain: 'rgb(var(--porcelain-rgb) / <alpha-value>)',
        limestone: 'rgb(var(--limestone-rgb) / <alpha-value>)',
        // Semantic
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        card: 'var(--card)',
        'card-foreground': 'var(--card-foreground)',
        popover: 'var(--popover)',
        'popover-foreground': 'var(--popover-foreground)',
        secondary: 'var(--secondary)',
        'secondary-foreground': 'var(--secondary-foreground)',
        muted: 'var(--muted)',
        'muted-foreground': 'var(--muted-foreground)',
        accent: 'var(--accent)',
        'accent-foreground': 'var(--accent-foreground)',
        destructive: 'var(--destructive)',
        'destructive-foreground': 'var(--destructive-foreground)',
        border: 'var(--border)',
        input: 'var(--input)',
        'input-background': 'var(--input-background)',
        ring: 'var(--ring)',
        surface: 'var(--card)',
        'surface-elevated': 'var(--secondary)',
        'border-subtle': 'var(--border-subtle)',
        'border-strong': 'var(--border-strong)',
        'text-primary': 'var(--foreground)',
        'text-secondary': 'var(--muted-foreground)',
        'text-tertiary': 'var(--muted-foreground)',
        'accent-muted': 'var(--accent-muted)',
        'accent-text': 'var(--accent-text, var(--color-accent))',
        // Legacy gray scale kept under primary.* for MembershipPage / Footer
        primary: {
          DEFAULT: 'var(--primary)',
          foreground: 'var(--primary-foreground)',
          50: '#f5f5f5',
          100: '#e6e6e6',
          200: '#cccccc',
          300: '#b3b3b3',
          400: '#999999',
          500: '#808080',
          600: '#666666',
          700: '#4d4d4d',
          800: '#333333',
          900: '#1a1a1a',
          950: '#0d0d0d',
        },
      },
      fontFamily: {
        sans: ['var(--font-body)', 'system-ui', 'sans-serif'],
        body: ['var(--font-body)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Georgia', 'serif'],
        mono: ['var(--font-body)', 'system-ui', 'sans-serif'],
      },
      fontWeight: {
        normal: '400',
      },
      borderRadius: {
        pier: '14px', // fields, menus, small panels
        'pier-md': '18px', // photos inset in a card, notices
        'pier-lg': '24px', // cards
        'pier-xl': '28px', // feature panels
      },
      boxShadow: {
        hairline: 'inset 0 0 0 1px var(--border)',
        subtle: '0 1px 2px 0 rgb(var(--ink-rgb) / 0.05)',
        card: '0 1px 0 rgb(var(--ink-rgb) / 0.03)',
        raised: '0 30px 60px -44px rgb(var(--ink-rgb) / 0.4)',
        modal: '0 16px 48px -12px rgb(var(--ink-rgb) / 0.18)',
        nav: '0 0 0 1px rgb(var(--ink-rgb) / 0.08), 0 6px 16px -10px rgb(var(--ink-rgb) / 0.25)',
        tabs: '0 0 0 1px rgb(var(--ink-rgb) / 0.08), 0 18px 40px -18px rgb(var(--ink-rgb) / 0.45)',
        lg: '0 8px 24px -12px rgb(var(--ink-rgb) / 0.1)',
        xl: '0 16px 48px -12px rgb(var(--ink-rgb) / 0.18)',
      },
      transitionDuration: {
        pier: '150ms',
      },
      animation: {
        'fade-in': 'fadeIn 0.5s ease-in-out',
        'radar-rise': 'radarRise 520ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'drawer-in': 'drawerIn 280ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: 0 },
          '100%': { opacity: 1 },
        },
        radarRise: {
          '0%': { opacity: 0, transform: 'translateY(6px)' },
          '100%': { opacity: 1, transform: 'translateY(0)' },
        },
        drawerIn: {
          '0%': { opacity: 0, transform: 'translateX(24px)' },
          '100%': { opacity: 1, transform: 'translateX(0)' },
        },
      },
    },
  },
  plugins: [],
};
