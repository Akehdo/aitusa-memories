import { defineConfig } from 'vite';

// относительные пути: сайт работает и в корне домена, и в подпапке GitHub Pages
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 700 } });
