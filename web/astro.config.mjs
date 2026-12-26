import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://tldr.benkol.com',
  output: 'static',
  // The dev server applies 'always' before the /api proxy below and would 404 every API call, so relax it there.
  trailingSlash: process.argv.includes('dev') ? 'ignore' : 'always',
  build: { format: 'directory' },
  vite: {
    server: {
      // `npm run dev:api` serves the API on :8787; proxy it so the site and API share an origin, like production.
      proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: false } },
    },
  },
});
