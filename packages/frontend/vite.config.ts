import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  envDir: '.',
  server: {
    proxy: {
      // Forward baseline assumptions JSON requests to the backend during local dev
      '/data/assumptions': {
        target: process.env.VITE_API_URL || 'http://localhost:3000',
        changeOrigin: true,
        // Preserve the full path including .json extension
        rewrite: (requestPath) => requestPath,
      },
    },
  },
  resolve: {
    alias: {
      '@omnis/shared': path.resolve(__dirname, '../shared/src'),
    },
  },
});
