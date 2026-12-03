import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    // 2026-12-03 (Mira): build time baked into the bundle, shown in the footer (src/lib/buildInfo.ts),
    // so Jack can tell at a glance whether the live site has the newest deploy.
    define: {
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    // 2026-11-19 (Jarvis): two pages — the app (index.html) and the landing page (welcome.html → /welcome).
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          welcome: path.resolve(__dirname, 'welcome.html'),
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
