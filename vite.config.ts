import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths work on GitHub Pages whatever the repository is called.
  base: './',
  plugins: [react()],
});
