import { defineConfig } from 'vite';

// base relativa: sirve igual en GitHub Pages (/dk-fter/) y dentro de Capacitor.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
});
