/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Primary colors
        primary: {
          DEFAULT: '#4A90D9',
          light: '#6BA3E0',
          dark: '#3A7BC8',
        },
        // Background colors
        background: {
          DEFAULT: '#F5F7FA',
          card: '#FFFFFF',
        },
        // Text colors
        text: {
          DEFAULT: '#333333',
          secondary: '#666666',
          muted: '#999999',
          hint: '#CCCCCC',
        },
        // Status colors
        success: '#27AE60',
        error: '#E74C3C',
        warning: '#F39C12',
        danger: '#FF5252',
        connected: '#4CAF50',
        disconnected: '#FF9800',
        // Border colors
        border: {
          DEFAULT: '#E0E0E0',
          light: '#F0F0F0',
        },
      },
    },
  },
  plugins: [],
}