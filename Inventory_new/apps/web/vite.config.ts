import { execFileSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The API's address; API_PORT moves it off :3000 when another program already uses that port.
const api = `http://localhost:${process.env.API_PORT ?? 3000}`;

/** version.json beside the site: the commit it was built from and when (the Owner Panel's Settings
 *  shows it, 2026-12-27). Without git the commit is left empty. */
const siteVersion = (): Plugin => ({
  name: 'site-version',
  apply: 'build',
  generateBundle() {
    let version = '';
    try {
      version = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
        cwd: import.meta.dirname,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      /* not a git folder */
    }
    this.emitFile({
      type: 'asset',
      fileName: 'version.json',
      source: JSON.stringify({ version, builtAt: new Date().toISOString() }),
    });
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), siteVersion()],
  // In development the API runs separately on :3000; same-origin /api keeps cookies simple.
  server: { proxy: { '/api': api } },
  // `vite preview` serves the built app (port 4173). It may be shared for review through a
  // temporary Cloudflare quick tunnel (*.trycloudflare.com), so that host is allowed here.
  preview: {
    port: 4173,
    strictPort: true,
    proxy: { '/api': api },
    allowedHosts: ['.trycloudflare.com'],
  },
});
