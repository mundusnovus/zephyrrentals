import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { preferredEncoding } from './http.mjs';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};
const compressible = new Set([
  '.html',
  '.css',
  '.js',
  '.json',
  '.webmanifest',
  '.svg',
  '.txt',
  '.xml',
]);

function* walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile()) yield full;
  }
}

/**
 * Indexes the built site once at startup. Text files are held in memory with
 * Brotli and gzip copies; images are streamed from disk. Only files found in
 * the build folder can ever be served, so request paths never touch the disk.
 */
export function createStaticFiles(root) {
  const files = new Map();
  if (fs.existsSync(root)) {
    for (const file of walk(root)) {
      const extension = path.extname(file);
      const url = '/' + path.relative(root, file).split(path.sep).join('/');
      const entry = { file, type: types[extension] || 'application/octet-stream', extension };
      if (compressible.has(extension)) {
        entry.raw = fs.readFileSync(file);
        entry.etag =
          '"' + createHash('sha256').update(entry.raw).digest('base64url').slice(0, 20) + '"';
        if (entry.raw.length > 1024) {
          entry.br = zlib.brotliCompressSync(entry.raw);
          entry.gzip = zlib.gzipSync(entry.raw);
        }
      } else {
        const stats = fs.statSync(file);
        entry.size = stats.size;
        entry.etag = `"${stats.size.toString(36)}-${Math.floor(stats.mtimeMs).toString(36)}"`;
      }
      files.set(url, entry);
    }
  }

  function find(pathname) {
    let end = pathname.length;
    while (end > 1 && pathname[end - 1] === '/') end -= 1;
    const trimmed = pathname.slice(0, end);
    return files.get(trimmed) || files.get((trimmed === '/' ? '' : trimmed) + '/index.html');
  }

  function cacheControl(entry, url) {
    if (entry.extension === '.html') return 'no-cache';
    // Stylesheets and scripts are requested with a content hash, so they never go stale.
    if (url.searchParams.has('v')) return 'public, max-age=31536000, immutable';
    if (url.pathname.startsWith('/assets/')) return 'public, max-age=604800';
    return 'public, max-age=300';
  }

  /** Serves a built file. Returns false when nothing matches, so the caller can 404. */
  function serve(req, res, url, { status = 200, pathname = url.pathname } = {}) {
    const entry = find(pathname);
    if (!entry) return false;
    const headers = {
      'Content-Type': entry.type,
      'Cache-Control': status === 200 ? cacheControl(entry, url) : 'no-cache',
      ETag: entry.etag,
    };
    if (status === 200 && req.headers['if-none-match'] === entry.etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }
    if (entry.raw) {
      const encoding = entry.br ? preferredEncoding(req) : '';
      const body = encoding === 'br' ? entry.br : encoding === 'gzip' ? entry.gzip : entry.raw;
      if (encoding) headers['Content-Encoding'] = encoding;
      headers.Vary = 'Accept-Encoding';
      headers['Content-Length'] = body.length;
      res.writeHead(status, headers);
      res.end(req.method === 'HEAD' ? undefined : body);
      return true;
    }
    headers['Content-Length'] = entry.size;
    res.writeHead(status, headers);
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    const stream = fs.createReadStream(entry.file);
    stream.on('error', () => res.destroy());
    // A visitor who cancels a photo mid-download must not leave the file open.
    res.on('close', () => stream.destroy());
    stream.pipe(res);
    return true;
  }

  return { serve, has: (pathname) => Boolean(find(pathname)), count: files.size };
}
