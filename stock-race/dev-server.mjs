/*
 * dev-server.mjs — stock-race をローカルで動かすための簡易サーバー。
 *
 *   cd ~/Desktop/Chart-Tool && node stock-race/dev-server.mjs
 *   → http://localhost:8788/stock-race/app/ （線） / stock-race/app-bar/ （バー）
 *
 * サイト全体を静的配信しつつ、/api/stock/* だけを api/stock.js に渡す。
 * 本番（Cloudflare）へ載せるときは api/stock.js をそのまま Worker / Pages Functions から呼べばよい。
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// api/stock.js は毎回読み直す（開発中に書き換えたらサーバー再起動なしで反映させるため）
async function loadHandler() {
  const mod = await import(`./api/stock.js?t=${Date.now()}`);
  return mod.handleStockRequest;
}

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = Number(process.env.PORT || 8788);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.webm': 'video/webm', '.mp4': 'video/mp4', '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2'
};

async function serveStatic(pathname, res) {
  let filePath = join(ROOT, normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(ROOT)) { res.writeHead(403).end('forbidden'); return; }

  try {
    const info = await stat(filePath);
    if (info.isDirectory()) filePath = join(filePath, 'index.html');
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404 not found');
    return;
  }

  try {
    const body = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    }).end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404 not found');
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname.startsWith('/api/stock')) {
    const handleStockRequest = await loadHandler();
    const response = await handleStockRequest(new Request(url.toString(), { method: req.method }));
    const headers = {};
    response.headers.forEach((value, key) => { headers[key] = value; });
    res.writeHead(response.status, headers).end(Buffer.from(await response.arrayBuffer()));
    return;
  }

  await serveStatic(url.pathname, res);
}).listen(PORT, () => {
  console.log(`stock-race dev server: http://localhost:${PORT}/stock-race/app/ （バー: /stock-race/app-bar/）`);
});
