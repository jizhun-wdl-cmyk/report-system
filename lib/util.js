'use strict';
const crypto = require('crypto');

function uid(prefix) {
  const s = crypto.randomBytes(6).toString('hex');
  return prefix ? prefix + '_' + s : s;
}

function token(n = 24) {
  return crypto.randomBytes(n).toString('hex');
}

function nowISO() {
  return new Date().toISOString();
}

// 生成业务单号：prefix + YYYYMMDD + 4位随机
function bizNo(prefix) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const day = '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
  const rand = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  return (prefix || 'NO') + day + rand;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function ok(res, data) {
  sendJson(res, 200, { code: 0, data: data === undefined ? null : data });
}

function fail(res, message, status = 200, code = 1) {
  sendJson(res, status, { code, message });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 10 * 1024 * 1024) { reject(new Error('payload too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const buf = Buffer.concat(chunks);
      if (!buf.length) return resolve({});
      try {
        const text = buf.toString('utf8');
        resolve(JSON.parse(text));
      } catch (e) {
        reject(new Error('invalid json'));
      }
    });
    req.on('error', reject);
  });
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return salt + ':' + hash;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const check = crypto.scryptSync(String(password), salt, 64).toString('hex');
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(check, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj && obj[k] !== undefined) out[k] = obj[k];
  return out;
}

function isTrue(v) {
  return v === true || v === 1 || v === '1' || v === 'true';
}

// 路由匹配：'/a/:id/b' 对 '/a/x/b' → { id: 'x' }，不匹配返回 null
function match(pattern, path) {
  const pp = pattern.split('/').filter(Boolean);
  const sp = path.split('/').filter(Boolean);
  if (pp.length !== sp.length) return null;
  const params = {};
  for (let i = 0; i < pp.length; i++) {
    if (pp[i].startsWith(':')) params[pp[i].slice(1)] = sp[i];
    else if (pp[i] !== sp[i]) return null;
  }
  return params;
}

module.exports = { uid, token, nowISO, bizNo, sendJson, ok, fail, readBody, hashPassword, verifyPassword, pick, isTrue, match };
