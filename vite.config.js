import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Versión visible en pantalla: la de package.json + el commit, así todos saben qué build están probando.
let commit = 'dev';
try { commit = execSync('git rev-parse --short HEAD').toString().trim(); } catch { /* sin git */ }

// base relativa: sirve igual en GitHub Pages (/dk-fter/) y dentro de Capacitor.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
  define: {
    __APP_VERSION__: JSON.stringify(`v${pkg.version} · ${commit}`),
  },
});
