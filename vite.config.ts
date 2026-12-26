import { publicAudio } from './server/publicAudio.ts';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [publicAudio],
  // Relative base so the build can be served from any folder.
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
