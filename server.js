import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BASE_BUILD = '20261124-hrga-workspace-22';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg']);
const BLOCKED_PREFIXES = ['/server.js', '/package.json', '/package-lock.json', '/tests/', '/database/', '/.git', '/DK/'];

function resolveStaticFilePath(reqPath) {
  let cleanPath = String(reqPath || '/').split('?')[0];
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch {
    return null;
  }
  if (cleanPath.includes('\0')) return null;

  if (cleanPath === '/vendor/xlsx.mjs') {
    return path.join(__dirname, 'node_modules', 'xlsx', 'xlsx.mjs');
  }
  if (cleanPath === '/vendor/leaflet/leaflet.css') {
    return path.join(__dirname, 'node_modules', 'leaflet', 'dist', 'leaflet.css');
  }
  if (cleanPath === '/vendor/leaflet/leaflet-src.esm.js') {
    return path.join(__dirname, 'node_modules', 'leaflet', 'dist', 'leaflet-src.esm.js');
  }
  if (cleanPath.startsWith('/vendor/leaflet/images/')) {
    const imgName = path.basename(cleanPath);
    if (/^[a-zA-Z0-9._-]+\.(?:png|svg)$/i.test(imgName)) {
      const candidateImg = path.join(__dirname, 'node_modules', 'leaflet', 'dist', 'images', imgName);
      if (fs.existsSync(candidateImg) && fs.statSync(candidateImg).isFile()) {
        return candidateImg;
      }
    }
    return null;
  }

  const normalized = path.posix.normalize(cleanPath);
  if (normalized.startsWith('..')) return null;

  for (const prefix of BLOCKED_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(prefix)) {
      return null;
    }
  }

  const rel = normalized.replace(/^\/+/, '');
  const candidate = path.join(__dirname, rel);
  if (!candidate.startsWith(__dirname)) return null;

  try {
    if (fs.existsSync(candidate)) {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) return candidate;
      if (stat.isDirectory()) {
        const indexCandidate = path.join(candidate, 'index.html');
        if (fs.existsSync(indexCandidate) && fs.statSync(indexCandidate).isFile()) {
          return indexCandidate;
        }
      }
    } else if (!path.extname(candidate)) {
      const htmlCandidate = `${candidate}.html`;
      if (fs.existsSync(htmlCandidate) && fs.statSync(htmlCandidate).isFile()) {
        return htmlCandidate;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function resolveCacheControl(req) {
  const reqPath = req.path || '/';
  if (
    reqPath.startsWith('/vendor/') ||
    reqPath.startsWith('/assets/vendor/') ||
    reqPath.startsWith('/assets/img/') ||
    reqPath.startsWith('/assets/contracts/')
  ) {
    return 'public, max-age=604800, stale-while-revalidate=86400';
  }
  if (req.query?._fresh) {
    return 'no-store, no-cache, must-revalidate, max-age=0';
  }
  if (
    reqPath === '/' ||
    reqPath === '/index.html' ||
    reqPath === '/404.html' ||
    reqPath === '/sw.js' ||
    reqPath === '/api/version' ||
    reqPath === '/version.json' ||
    reqPath === '/apply' ||
    reqPath.startsWith('/apply/') ||
    reqPath === '/form' ||
    reqPath.startsWith('/form/') ||
    reqPath === '/disc' ||
    reqPath.startsWith('/disc/') ||
    reqPath === '/spm' ||
    reqPath.startsWith('/spm/')
  ) {
    return 'no-store, no-cache, must-revalidate, max-age=0';
  }
  if (reqPath.startsWith('/assets/js/') || reqPath.startsWith('/assets/css/')) {
    return 'no-cache, must-revalidate, max-age=0';
  }
  return 'no-cache, must-revalidate, max-age=0';
}

function shouldStampVersion(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (!['.html', '.js', '.mjs'].includes(ext)) return false;
  const rel = path.relative(__dirname, filePath).replace(/\\/g, '/');
  if (rel.startsWith('node_modules/') || rel.startsWith('assets/contracts/') || rel.startsWith('templates/')) {
    return false;
  }
  return true;
}

function collectVersionedFilePaths() {
  const files = [
    path.join(__dirname, 'index.html'),
    path.join(__dirname, '404.html'),
    path.join(__dirname, 'sw.js'),
    path.join(__dirname, 'apply', 'index.html'),
    path.join(__dirname, 'form', 'index.html'),
    path.join(__dirname, 'disc', 'index.html'),
    path.join(__dirname, 'spm', 'index.html')
  ];
  const scanDir = (dirPath, exts) => {
    if (!fs.existsSync(dirPath)) return;
    for (const item of fs.readdirSync(dirPath, { withFileTypes: true })) {
      if (item.isFile() && exts.has(path.extname(item.name).toLowerCase())) {
        files.push(path.join(dirPath, item.name));
      }
    }
  };
  scanDir(path.join(__dirname, 'assets', 'js'), new Set(['.js', '.mjs']));
  scanDir(path.join(__dirname, 'assets', 'css'), new Set(['.css']));
  return files.filter(f => fs.existsSync(f)).sort();
}

export function createAssetCache() {
  const cache = new Map();
  let cachedVersion = '';
  let cachedVersionAt = 0;

  function computeAssetVersion({ force = false } = {}) {
    const now = Date.now();
    if (!force && cachedVersion && (now - cachedVersionAt) < 1500) {
      return cachedVersion;
    }
    const hash = crypto.createHash('sha1');
    const files = collectVersionedFilePaths();
    for (const filePath of files) {
      try {
        const stat = fs.statSync(filePath);
        const rel = path.relative(__dirname, filePath).replace(/\\/g, '/');
        hash.update(`${rel}:${stat.size}:${Math.trunc(stat.mtimeMs)};`);
      } catch {}
    }
    cachedVersion = `${BASE_BUILD}-${hash.digest('hex').slice(0, 10)}`;
    cachedVersionAt = now;
    return cachedVersion;
  }

  function loadEntry(filePath, liveVersion = null) {
    const stat = fs.statSync(filePath);
    const appliedVersion = liveVersion && shouldStampVersion(filePath) ? String(liveVersion) : '';
    const existing = cache.get(filePath);
    if (
      existing &&
      existing.mtimeMs === stat.mtimeMs &&
      existing.size === stat.size &&
      existing.appliedVersion === appliedVersion
    ) {
      return existing;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    let raw = fs.readFileSync(filePath);
    if (appliedVersion) {
      const text = raw.toString('utf8');
      if (text.includes(BASE_BUILD)) {
        raw = Buffer.from(text.replaceAll(BASE_BUILD, appliedVersion), 'utf8');
      }
    }
    const verSuffix = appliedVersion ? `-${appliedVersion.slice(-10)}` : '';
    const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}${verSuffix}"`;
    let gzip = null;
    let brotli = null;
    if (COMPRESSIBLE_EXTS.has(ext) && raw.length >= 512) {
      gzip = zlib.gzipSync(raw, { level: 6 });
      brotli = zlib.brotliCompressSync(raw, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 4
        }
      });
    }

    const entry = {
      filePath,
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      appliedVersion,
      etag,
      contentType,
      raw,
      gzip,
      brotli
    };
    cache.set(filePath, entry);
    return entry;
  }

  function warmDirectory(dirPath, extensions, liveVersion = null) {
    if (!fs.existsSync(dirPath)) return;
    for (const item of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const fullPath = path.join(dirPath, item.name);
      if (item.isFile() && extensions.has(path.extname(item.name).toLowerCase())) {
        try {
          loadEntry(fullPath, liveVersion);
        } catch {}
      }
    }
  }

  function warmCoreAssets() {
    const liveVersion = computeAssetVersion({ force: true });
    const coreFiles = [
      path.join(__dirname, 'index.html'),
      path.join(__dirname, '404.html'),
      path.join(__dirname, 'sw.js'),
      path.join(__dirname, 'apply', 'index.html'),
      path.join(__dirname, 'form', 'index.html'),
      path.join(__dirname, 'disc', 'index.html'),
      path.join(__dirname, 'spm', 'index.html'),
      path.join(__dirname, 'node_modules', 'xlsx', 'xlsx.mjs')
    ];
    for (const f of coreFiles) {
      if (fs.existsSync(f)) {
        try {
          loadEntry(f, liveVersion);
        } catch {}
      }
    }
    warmDirectory(path.join(__dirname, 'assets', 'js'), new Set(['.js', '.mjs']), liveVersion);
    warmDirectory(path.join(__dirname, 'assets', 'css'), new Set(['.css']), liveVersion);
    warmDirectory(path.join(__dirname, 'assets', 'vendor', 'leaflet'), new Set(['.js', '.css']), liveVersion);
    warmDirectory(path.join(__dirname, 'assets', 'vendor', 'leaflet', 'images'), new Set(['.png']), liveVersion);
    warmDirectory(path.join(__dirname, 'templates'), new Set(['.html']), liveVersion);
    warmDirectory(path.join(__dirname, 'assets', 'contracts'), new Set(['.html', '.json']), liveVersion);
    return cache.size;
  }

  return {
    cache,
    loadEntry,
    warmCoreAssets,
    computeAssetVersion
  };
}

export function createApp({ warmOnStart = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  const assetCache = createAssetCache();
  if (warmOnStart) {
    assetCache.warmCoreAssets();
  }

  app.get('/healthz', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      build: BASE_BUILD,
      assetVersion: assetCache.computeAssetVersion(),
      cachedAssets: assetCache.cache.size,
      uptime: Math.round(process.uptime())
    });
  });

  const handleVersion = (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({
      ok: true,
      build: BASE_BUILD,
      assetVersion: assetCache.computeAssetVersion()
    });
  };
  app.get('/api/version', handleVersion);
  app.get('/version.json', handleVersion);

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next();
    }
    const filePath = resolveStaticFilePath(req.path);
    if (!filePath) {
      return next();
    }
    try {
      const liveVersion = assetCache.computeAssetVersion();
      const entry = assetCache.loadEntry(filePath, liveVersion);
      const cacheControl = resolveCacheControl(req);
      res.setHeader('Content-Type', entry.contentType);
      res.setHeader('ETag', entry.etag);
      res.setHeader('Cache-Control', cacheControl);
      if (cacheControl.includes('no-store') || cacheControl.includes('no-cache')) {
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }

      if (!req.query?._fresh) {
        const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
        if (ifNoneMatch && (ifNoneMatch === entry.etag || ifNoneMatch === '*')) {
          return res.status(304).end();
        }
      }

      if (entry.gzip || entry.brotli) {
        res.setHeader('Vary', 'Accept-Encoding');
        const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
        if (entry.brotli && /\bbr\b/.test(acceptEncoding)) {
          res.setHeader('Content-Encoding', 'br');
          res.setHeader('Content-Length', String(entry.brotli.length));
          return res.status(200).end(req.method === 'HEAD' ? undefined : entry.brotli);
        }
        if (entry.gzip && /\bgzip\b/.test(acceptEncoding)) {
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Content-Length', String(entry.gzip.length));
          return res.status(200).end(req.method === 'HEAD' ? undefined : entry.gzip);
        }
      }

      res.setHeader('Content-Length', String(entry.raw.length));
      return res.status(200).end(req.method === 'HEAD' ? undefined : entry.raw);
    } catch {
      return next();
    }
  });

  app.use((req, res) => {
    res.status(404).sendFile(path.join(__dirname, '404.html'));
  });

  return { app, assetCache };
}

const isDirectEntry = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectEntry) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = '0.0.0.0';
  const { app, assetCache } = createApp({ warmOnStart: true });
  app.listen(PORT, HOST, () => {
    console.log(`HR&GA Workspace static server listening on http://${HOST}:${PORT} (${assetCache.cache.size} pre-warmed assets)`);
  });
}
