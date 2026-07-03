/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}', './index.html'],
  theme: {
    extend: {
      colors: {
        charcoal: {
          DEFAULT: '#1a1a2e',
          50: '#2d2d44',
          100: '#25253b',
          200: '#1a1a2e',
          300: '#141425',
          400: '#0f0f1c',
        },
        navy: {
          900: '#0a0e1a',
          800: '#0f1629',
          700: '#1a2744',
          600: '#243656',
          500: '#2e4268',
          400: '#3b5998',
          300: '#5b7ec2',
        },
        surface: {
          DEFAULT: '#16213e',
          light: '#1c2a4a',
          dark: '#0f1a30',
          hover: '#1e3054',
        },
        accent: {
          DEFAULT: '#e2e8f0',
          muted: '#94a3b8',
          dim: '#64748b',
          bright: '#f8fafc',
        },
        // Reputation star domain colors (from design doc)
        domain: {
          geopolitics: '#e53e3e',
          medicine: '#3182ce',
          economics: '#38a169',
          technology: '#805ad5',
          society: '#dd6b20',
        },
        // Consensus/heatmap colors
        consensus: {
          high: '#38a169',
          medium: '#d69e2e',
          low: '#e53e3e',
        },
        // Status colors
        status: {
          active: '#38a169',
          voting: '#d69e2e',
          closing: '#e53e3e',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Roboto', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      borderRadius: {
        card: '0.75rem',
        bubble: '1.25rem',
      },
      boxShadow: {
        card: '0 2px 8px rgba(0, 0, 0, 0.3)',
        'card-hover': '0 4px 16px rgba(0, 0, 0, 0.4)',
        glow: '0 0 12px rgba(99, 102, 241, 0.3)',
      },
      animation: {
        pulse: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'fade-in': 'fadeIn 0.3s ease-in-out',
        'star-glow': 'starGlow 1.5s ease-in-out',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        starGlow: {
          '0%': { filter: 'brightness(1)' },
          '50%': { filter: 'brightness(1.3)' },
          '100%': { filter: 'brightness(1)' },
        },
      },
      spacing: {
        header: '4rem',
        tabs: '2.5rem',
      },
    },
  },
  plugins: [],
};
