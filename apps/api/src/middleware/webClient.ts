import express, { Router } from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * Serves the built web client (`apps/web/dist`) from the API process so a single port
 * answers both the SPA and `/api/v1`. Only mounted when `WEB_DIST_DIR` is set — the
 * Vite dev server with its `/api` proxy stays the path for `pnpm dev`.
 *
 * Vite emits content-hashed files under `assets/`, so those are cacheable forever;
 * `index.html` references the current hashes and must always be revalidated or a
 * deploy would leave browsers pointing at assets that no longer exist.
 */
export function buildWebClientRouter(distDir: string): Router {
  const indexHtml = path.join(distDir, 'index.html');
  if (!existsSync(indexHtml)) {
    throw new Error(`WEB_DIST_DIR=${distDir} has no index.html — run \`pnpm --filter @a-rss/web build\` first`);
  }

  const router = Router();
  router.use(
    express.static(distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.startsWith(path.join(distDir, 'assets') + path.sep)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );

  // History-API fallback: any other HTML navigation gets the shell and react-router takes
  // over. API paths are excluded so an unknown `/api/...` route still 404s as JSON.
  router.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || !req.accepts('html')) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexHtml);
  });

  return router;
}
