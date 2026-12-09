'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const db = require('./lib/db');
const util = require('./lib/util');
const { apiHandler } = require('./lib/api');
const { seedIfEmpty, migrateDefaults } = require('./lib/seed');

const PORT = parseInt(process.env.PORT || '3000', 10);
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    res.writeHead(200, { 'Content-Type': type });
    res.end(buf);
  });
}

function safeJoin(base, urlPath) {
  const target = path.normalize(path.join(base, urlPath));
  if (target !== base && !target.startsWith(base + path.sep)) return null;
  return target;
}

async function handle(req, res) {
  let url;
  try { url = new URL(req.url, 'http://' + (req.headers.host || 'localhost')); }
  catch (e) { return util.sendJson(res, 400, { code: 1, message: 'bad url' }); }

  const pathname = decodeURIComponent(url.pathname);
  const method = req.method;

  // API
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    const apiPath = pathname.slice(4) || '/';
    const ctx = { path: apiPath, method, query: Object.fromEntries(url.searchParams.entries()), params: {}, body: {} };
    if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
      try { ctx.body = await util.readBody(req); }
      catch (e) { return util.fail(res, '请求体格式有误'); }
    }
    return apiHandler(req, res, ctx);
  }

  // 公开页（报告验证 / 电池二维码 / 电池护照 / 欧盟电池二维码护照）
  if (pathname.startsWith('/p/eu/')) return sendFile(res, path.join(PUBLIC_DIR, 'eu-passport.html'));
  if (pathname.startsWith('/r/') || pathname.startsWith('/b/') || pathname.startsWith('/p/')) {
    return sendFile(res, path.join(PUBLIC_DIR, 'public.html'));
  }

  // 静态资源
  const rel = pathname === '/' ? '/index.html' : pathname;
  const filePath = safeJoin(PUBLIC_DIR, rel);
  if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    return sendFile(res, filePath);
  }

  // SPA 回退
  return sendFile(res, path.join(PUBLIC_DIR, 'index.html'));
}

async function main() {
  if (process.argv.includes('--seed')) {
    seedIfEmpty();
    console.log('[seed] 完成，现有集合:', Object.keys(db.all()).join(', '));
    process.exit(0);
  }
  const storage = await db.init();
  const seeded = seedIfEmpty();
  migrateDefaults();
  console.log('[system] 存储方式:', storage, seeded ? '(已初始化演示数据)' : '(使用现有数据)');

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      console.error('[server] 未捕获错误:', e);
      try { util.fail(res, '服务器内部错误', 500); } catch (_) {}
    });
  });

  server.listen(PORT, () => {
    console.log('[system] 已启动: http://localhost:' + PORT);
    console.log('[system] 公司账号: jizhun / admin123  平台超管: admin / admin123');
  });
}

main().catch((e) => { console.error(e); process.exit(1); });
