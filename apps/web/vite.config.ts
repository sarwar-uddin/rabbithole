import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Served at sarwaruddin.com/rabbithole/ (GitHub Pages project site).
export default defineConfig({
  base: '/rabbithole/',
  plugins: [react(), tailwindcss()],
  server: { host: '127.0.0.1', port: 5190 },
  preview: { host: '127.0.0.1', port: 4190 },
  build: { outDir: 'dist', sourcemap: true },
  test: { name: 'web', environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
});
