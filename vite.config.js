import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          // Do NOT force-split recharts/d3 — causes "Cannot access before initialization"
          if (
            id.includes('node_modules/react-dom') ||
            id.includes('node_modules\\react-dom') ||
            id.includes('node_modules/react/') ||
            id.includes('node_modules\\react\\') ||
            id.includes('node_modules/react-router') ||
            id.includes('node_modules\\react-router')
          ) {
            return 'react-vendor';
          }
          if (id.includes('jspdf') || id.includes('html2canvas')) return 'pdf';
          if (id.includes('framer-motion') || id.includes('motion-dom') || id.includes('motion-utils')) {
            return 'motion';
          }
          if (id.includes('dexie')) return 'dexie';
          if (id.includes('lucide-react')) return 'icons';
          return undefined;
        },
      },
    },
  },
  // Absolute base so /login, /dashboard etc. still load /assets/*.js
  // (relative './assets' breaks on Hostinger SPA routes → MIME text/html error)
  base: '/',
});
