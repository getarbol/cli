import { defineConfig } from 'cf/config';

// https://cli.getarbol.com: a page and the two installers, as static assets and no code, so Cloudflare charges for no
// request, however many come. The programs are in the GitHub releases. Cloudflare Workers Builds deploys it when it
// changes on main: root directory site/, `npx cf deploy`.
export default defineConfig({
  worker: {
    name: 'project-arbol-cli',
    compatibilityDate: '2026-10-01',
    // Every log, invocation and trace is kept, with the query of each address.
    observability: {
      enabled: false,
      headSamplingRate: 1,
      redactQueryString: false,
      logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true },
      traces: { enabled: true, headSamplingRate: 1, persist: true },
      issues: { enabled: true },
    },
    domains: ['cli.getarbol.com'],
    workersDev: false,
    previewUrls: false,
    // The files are public/, which Vite copies as they are.
    assets: { htmlHandling: 'auto-trailing-slash', notFoundHandling: 'none' },
  },
});
