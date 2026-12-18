import { defineConfig } from 'vite';

// relative base so the built site works from any folder, including GitHub Pages
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 1200 } });
