/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths work on GitHub Pages whatever the repository is called.
  base: './',
  plugins: [react()],
  test: {
    setupFiles: ['src/test/setup.ts'],
    // Blank, so tests behave the same whatever keys are in .env.local.
    env: { VITE_ALPHA_VANTAGE_KEY: '', VITE_MASSIVE_KEY: '' },
    testTimeout: 20_000,
    coverage: { include: ['src/**'], exclude: ['src/test/**', 'src/**/*.test.*', 'src/main.tsx'] },
  },
});
