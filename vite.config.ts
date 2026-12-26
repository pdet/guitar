import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build can be served from any folder.
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
