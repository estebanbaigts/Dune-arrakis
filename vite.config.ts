import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { packs } from './production/web/packs.mjs';

export default defineConfig({
  // relative addresses: the built site works from any folder of any host
  base: './',
  plugins: [react(), packs()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200, // three.js, shaders included
  },
});
