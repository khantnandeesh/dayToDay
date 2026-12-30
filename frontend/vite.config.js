import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import oldBrowsers from './old-browsers.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const backend = 'http://127.0.0.1:5000';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), oldBrowsers()],
  worker: { format: 'es' },
  resolve: { alias: { '@': path.resolve(root, 'src') } },
  server: {
    host: '0.0.0.0',
    port: 3000,
    proxy: {
      '/api': backend,
      '/mcp': backend,
      '/oauth': backend,
      '/.well-known': backend,
    },
  },
});
