import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { buildWebClientRouter } from '../src/middleware/webClient.js';

// Exercises the SPA router over a real socket: express.static and sendFile are the
// behavior under test, so stubbing req/res would prove nothing.
describe('buildWebClientRouter', () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    const dist = mkdtempSync(path.join(tmpdir(), 'arss-web-dist-'));
    mkdirSync(path.join(dist, 'assets'));
    writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>shell</title>');
    writeFileSync(path.join(dist, 'assets', 'index-abc123.js'), 'console.log(1)');
    writeFileSync(path.join(dist, 'logo.svg'), '<svg/>');

    const app = express();
    app.get('/api/v1/ping', (_req, res) => { res.json({ ok: true }); });
    app.use(buildWebClientRouter(dist));
    app.use((_req, res) => { res.status(404).json({ error: 'not_found' }); });
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('no port');
    base = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  });

  it('throws when the dist dir has no index.html', () => {
    expect(() => buildWebClientRouter(mkdtempSync(path.join(tmpdir(), 'arss-empty-')))).toThrow(/index\.html/);
  });

  it('serves hashed assets as immutable', async () => {
    const res = await fetch(`${base}/assets/index-abc123.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  });

  it('serves root-level static files without the immutable header', async () => {
    const res = await fetch(`${base}/logo.svg`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).not.toContain('immutable');
  });

  it('falls back to index.html for HTML navigations', async () => {
    for (const p of ['/', '/settings', '/feed/source/abc']) {
      const res = await fetch(`${base}${p}`, { headers: { accept: 'text/html' } });
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-cache');
      expect(await res.text()).toContain('shell');
    }
  });

  it('leaves /api paths and non-HTML requests to the API handlers', async () => {
    const api = await fetch(`${base}/api/v1/ping`);
    expect(await api.json()).toEqual({ ok: true });

    const unknownApi = await fetch(`${base}/api/v1/nope`, { headers: { accept: 'text/html' } });
    expect(unknownApi.status).toBe(404);
    expect(await unknownApi.json()).toEqual({ error: 'not_found' });

    const json = await fetch(`${base}/missing.json`, { headers: { accept: 'application/json' } });
    expect(json.status).toBe(404);
  });
});
