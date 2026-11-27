/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// MAPILLARY_*, APP_* und GOOGLE_MAPS_* Variablen aus .env werden zusätzlich zu VITE_* an den
// Client weitergereicht. Hinweis: Diese Schlüssel sind im Browser immer sichtbar – deshalb nur
// Client-Tokens bzw. eingeschränkte Browser-Keys verwenden (siehe README).
export default defineConfig({
  plugins: [react()],
  envPrefix: ['VITE_', 'MAPILLARY_', 'APP_', 'GOOGLE_MAPS_'],
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    // MapLibre GL allein ist ~1 MB (separat nachgeladen) – Warnung erst darüber
    chunkSizeWarningLimit: 1200,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
