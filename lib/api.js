'use strict';
const db = require('./db');
const auth = require('./auth');
const util = require('./util');

const QR = (() => { try { return require('qrcode'); } catch (e) { return null; } })();

const CRUD = {
  customers: { search: ['name', 'contact', 'phone'] },
  suppliers: { search: ['name', 'contact', 'phone'] },
  products: { search: ['name', 'model', 'category'] },
  cases: { search: ['no', 'title'], no: 'AJ' },
  samples: { search: ['no', 'name'], no: 'YP' },
  quotations: { search: ['no'], no: 'BJ' },
  contracts: { search: ['no'], no: 'HT' },
  payments: { search: ['no'], no: 'SK' },
  payables: { search: ['no'], no: 'YF' },
  invoices: { search: ['no'], no: 'FP' },
  bankAccounts: { search: ['bank', 'account', 'holder'] },
  reportTypes: { search: ['code', 'name', 'category'] },
  reports: { search: ['no', 'title'], no: 'report', sort: 'createdAt_desc' },
  batteries: { search: ['gtin', 'batch', 'serial', 'cellModel'] },
  batteryTemplates: { search: ['name', 'type'] },
  batteryBatches: { search: ['name'] },
  batteryLanguages: { search: ['code', 'name'] },
  serialRules: { search: ['name', 'prefix'] },
  cells: { search: ['model', 'chemistry', 'manufacturer'] },
  numberConfigs: { search: ['bizType', 'prefix'] },
  processConfigs: { search: ['name'] },
  departments: { search: ['name'] },
  roles: { search: ['name', 'key'] },
  users: { search: ['username', 'name', 'mobile'] },
  dicts: { search: ['type', 'label', 'value'] },
  auditLogs: { search: ['action', 'detail'] }
};

function nextNo(companyId, bizKey, fallbackPrefix) {
  const cfg = db.list('numberConfigs').find((c) => c.companyId === companyId && c.bizType === bizKey);
  if (cfg) {
    const d = new Date();
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    const seq = String(cfg.nextValue || 1).padStart(4, '0');
    const no = cfg.format
      .replace(/{yyyy}/g, String(d.getFullYear()))
      .replace(/{mm}/g, pad(d.getMonth() + 1))
      .replace(/{dd}/g, pad(d.getDate()))
      .replace(/{seq:4}/g, seq)
      .replace(/{seq}/g, seq);
    cfg.nextValue = (cfg.nextValue || 1) + 1;
    db.persist(['numberConfigs']);
    return no;
  }
  return util.bizNo(fallbackPrefix || 'NO');
}

function scopeOf(ctx) {
  if (ctx.user && ctx.user.isSuperAdmin) {
    return ctx.query.companyId ? { companyId: ctx.query.companyId } : {};
  }
  return { companyId: ctx.user.companyId };
}

function listHandler(collection, opts) {
  return (ctx, res) => {
    let arr = db.list(collection);
    const scope = scopeOf(ctx);
    if (scope.companyId) arr = arr.filter((x) => x.companyId === scope.companyId);
    else if (!ctx.user.isSuperAdmin) arr = arr.filter((x) => x.companyId === ctx.user.companyId);

    const q = String(ctx.query.q || '').trim();
    if (q && opts.search) {
      arr = arr.filter((x) => opts.search.some((k) => String(x[k] || '').toLowerCase().includes(q.toLowerCase())));
    }
    for (const k of Object.keys(ctx.query)) {
      if (['q', 'page', 'pageSize', 'companyId'].includes(k)) continue;
      const v = ctx.query[k];
      if (v !== undefined && v !== '') arr = arr.filter((x) => String(x[k]) === String(v));
    }
    const sortCfg = opts.sort || 'createdAt_desc';
    const [sk, sd] = sortCfg.split('_');
    arr.sort((a, b) => {
      const av = a[sk], bv = b[sk];
      if (av == null) return 1; if (bv == null) return -1;
      const cmp = String(av).localeCompare(String(bv), 'zh-CN', { numeric: true });
      return sd === 'asc' ? cmp : -cmp;
    });

    const page = Math.max(1, parseInt(ctx.query.page || '1', 10) || 1);
    const pageSize = Math.min(200, Math.max(1, parseInt(ctx.query.pageSize || '50', 10) || 50));
    const total = arr.length;
    const list = arr.slice((page - 1) * pageSize, page * pageSize);
    return util.ok(res, { list, total, page, pageSize });
  };
}

function createHandler(collection, opts) {
  return async (ctx, res) => {
    const data = ctx.body || {};
    delete data.id;
    const companyId = (ctx.user.isSuperAdmin && data.companyId) ? data.companyId : ctx.user.companyId;
    const rec = { id: util.uid(collection.slice(0, 3)), companyId, ...data, createdAt: util.nowISO() };
    if (collection === 'users' && rec.password) { rec.passwordHash = util.hashPassword(rec.password); }
    delete rec.password;
    if (opts.no && !rec.no) rec.no = nextNo(companyId, opts.no, opts.no);
    db.coll(collection).push(rec);
    await db.persist([collection]);
    log(ctx, 'create', collection + ': ' + (rec.no || rec.name || rec.id));
    return util.ok(res, rec);
  };
}

function getHandler(collection) {
  return (ctx, res, id) => {
    const rec = db.get(collection, id);
    if (!rec) return util.fail(res, '记录不存在');
    if (ctx.user && !ctx.user.isSuperAdmin && rec.companyId && rec.companyId !== ctx.user.companyId) return util.fail(res, '无权访问', 200, 403);
    return util.ok(res, rec);
  };
}

function updateHandler(collection) {
  return async (ctx, res, id) => {
    const rec = db.get(collection, id);
    if (!rec) return util.fail(res, '记录不存在');
    if (ctx.user && !ctx.user.isSuperAdmin && rec.companyId && rec.companyId !== ctx.user.companyId) return util.fail(res, '无权访问', 200, 403);
    const data = ctx.body || {};
    delete data.id; delete data.companyId; delete data.createdAt;
    if (collection === 'users') {
      if (data.password) rec.passwordHash = util.hashPassword(data.password);
      delete data.password;
    }
    Object.assign(rec, data, { updatedAt: util.nowISO() });
    await db.persist([collection]);
    log(ctx, 'update', collection + ': ' + (rec.no || rec.name || rec.id));
    return util.ok(res, rec);
  };
}

function deleteHandler(collection) {
  return async (ctx, res, id) => {
    const arr = db.coll(collection);
    const idx = arr.findIndex((x) => x.id === id);
    if (idx < 0) return util.fail(res, '记录不存在');
    const rec = arr[idx];
    if (ctx.user && !ctx.user.isSuperAdmin && rec.companyId && rec.companyId !== ctx.user.companyId) return util.fail(res, '无权访问', 200, 403);
    arr.splice(idx, 1);
    await db.persist([collection]);
    log(ctx, 'delete', collection + ': ' + id);
    return util.ok(res, { id });
  };
}

function log(ctx, action, detail) {
  if (!ctx.user) return;
  const rec = {
    id: util.uid('log'), companyId: ctx.user.isSuperAdmin ? (ctx.query.companyId || null) : ctx.user.companyId,
    userId: ctx.user.id, action, detail, ip: ctx.ip || '', createdAt: util.nowISO()
  };
  db.coll('auditLogs').push(rec);
  db.persist(['auditLogs']);
}

async function qrBuffer(text, size) {
  if (!QR) return null;
  try { return await QR.toBuffer(String(text), { width: size, margin: 2 }); } catch (e) { return null; }
}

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

// ==================== 特殊业务接口 ====================

function dashboard(ctx, res) {
  const cnt = (col) => {
    const arr = db.list(col);
    if (ctx.user.isSuperAdmin) return arr.length;
    return arr.filter((x) => x.companyId === ctx.user.companyId).length;
  };
  const recent = db.list('reports')
    .filter((x) => ctx.user.isSuperAdmin || x.companyId === ctx.user.companyId)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 8);
  return util.ok(res, {
    counts: {
      reports: cnt('reports'), cases: cnt('cases'), customers: cnt('customers'),
      batteries: cnt('batteries'), payments: cnt('payments'), quotations: cnt('quotations')
    },
    recentReports: recent
  });
}

async function reportGenerate(ctx, res) {
  const { typeId, data } = ctx.body || {};
  if (!typeId || !data) return util.fail(res, '缺少报告类型或内容');
  const type = db.get('reportTypes', typeId);
  if (!type) return util.fail(res, '报告类型不存在');
  const companyId = ctx.user.companyId;
  const rec = {
    id: util.uid('rep'), companyId, no: nextNo(companyId, 'report', 'BG'),
    title: (data.title || type.name || '检测报告'), typeId,
    customerId: data.customerId || '', productId: data.productId || '', caseId: data.caseId || '',
    status: 'draft', data, qrToken: util.token(16), version: 1,
    createdAt: util.nowISO(), updatedAt: util.nowISO()
  };
  db.coll('reports').push(rec);
  await db.persist(['reports']);
  log(ctx, 'generate', '生成报告 ' + rec.no);
  return util.ok(res, rec);
}

async function reportBatch(ctx, res) {
  const { typeId, rows } = ctx.body || {};
  if (!typeId || !Array.isArray(rows) || !rows.length) return util.fail(res, '缺少类型或批量数据');
  const type = db.get('reportTypes', typeId);
  if (!type) return util.fail(res, '报告类型不存在');
  const companyId = ctx.user.companyId;
  const created = [];
  for (const data of rows) {
    const rec = {
      id: util.uid('rep'), companyId, no: nextNo(companyId, 'report', 'BG'),
      title: (data.title || type.name || '检测报告'), typeId,
      customerId: data.customerId || '', productId: data.productId || '', status: 'draft',
      data, qrToken: util.token(16), version: 1, createdAt: util.nowISO(), updatedAt: util.nowISO()
    };
    db.coll('reports').push(rec);
    created.push(rec);
  }
  await db.persist(['reports']);
  log(ctx, 'batch', '批量生成报告 ' + created.length + ' 份');
  return util.ok(res, created);
}

function reportPublish(ctx, res, id) {
  const rec = db.get('reports', id);
  if (!rec) return util.fail(res, '报告不存在');
  rec.status = 'published'; rec.publishedAt = util.nowISO(); rec.updatedAt = util.nowISO();
  db.persist(['reports']);
  log(ctx, 'publish', '发布报告 ' + rec.no);
  return util.ok(res, rec);
}

function reportVoid(ctx, res, id) {
  const rec = db.get('reports', id);
  if (!rec) return util.fail(res, '报告不存在');
  rec.status = 'void'; rec.updatedAt = util.nowISO();
  db.persist(['reports']);
  log(ctx, 'void', '作废报告 ' + rec.no);
  return util.ok(res, rec);
}

function reportStatistics(ctx, res) {
  const reports = db.list('reports').filter((x) => ctx.user.isSuperAdmin || x.companyId === ctx.user.companyId);
  const byStatus = {};
  const byType = {};
  for (const r of reports) {
    byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    const t = db.get('reportTypes', r.typeId);
    const tn = t ? t.name : '其他';
    byType[tn] = (byType[tn] || 0) + 1;
  }
  const days = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    days.push({ date: key, count: reports.filter((r) => (r.createdAt || '').slice(0, 10) === key).length });
  }
  return util.ok(res, { total: reports.length, byStatus, byType, days });
}

async function batteryGenerateSerials(ctx, res) {
  const { productId, batch, count, prefix, startSeq } = ctx.body || {};
  const n = parseInt(count || '0', 10);
  if (!productId || n <= 0) return util.fail(res, '参数有误');
  const created = [];
  for (let i = 0; i < n; i++) {
    const seq = (parseInt(startSeq || '1', 10) + i);
    const serial = prefix ? prefix + String(seq).padStart(6, '0') : util.uid('SN');
    const rec = {
      id: util.uid('bat'), companyId: ctx.user.companyId, productId, batch: batch || '',
      serial, gtin: '', cellModel: '', capacity: 0, voltage: 0, status: 'active',
      qrToken: util.token(16), dynamic: { status: 'in_stock', lastStatusUpdate: util.nowISO(), events: [] },
      createdAt: util.nowISO(), updatedAt: util.nowISO()
    };
    db.coll('batteries').push(rec);
    created.push(rec);
  }
  await db.persist(['batteries']);
  log(ctx, 'serials', '批量生成序列号 ' + n + ' 个');
  return util.ok(res, created);
}

function batteryDynamic(ctx, res, id) {
  const rec = db.get('batteries', id);
  if (!rec) return util.fail(res, '电池不存在');
  const upd = ctx.body || {};
  rec.dynamic = Object.assign({}, rec.dynamic || {}, upd, { lastStatusUpdate: util.nowISO() });
  rec.dynamic.events = rec.dynamic.events || [];
  rec.dynamic.events.push({ at: util.nowISO(), type: 'update', by: ctx.user.name || ctx.user.username });
  rec.dynamic.events = rec.dynamic.events.slice(-50);
  rec.updatedAt = util.nowISO();
  db.persist(['batteries']);
  log(ctx, 'dynamic', '更新电池动态 ' + rec.serial);
  return util.ok(res, rec);
}

function batteryStatistics(ctx, res) {
  const arr = db.list('batteries').filter((x) => ctx.user.isSuperAdmin || x.companyId === ctx.user.companyId);
  const byStatus = {};
  for (const b of arr) {
    const st = (b.dynamic && b.dynamic.status) || 'unknown';
    byStatus[st] = (byStatus[st] || 0) + 1;
  }
  return util.ok(res, { total: arr.length, byStatus, recent: arr.slice(-10) });
}

function publicReport(ctx, res, token) {
  const rec = db.list('reports').find((x) => x.qrToken === token);
  if (!rec) return util.fail(res, '报告不存在或编号有误', 200, 404);
  const company = rec.companyId ? db.get('companies', rec.companyId) : null;
  const type = rec.typeId ? db.get('reportTypes', rec.typeId) : null;
  return util.ok(res, {
    no: rec.no, title: rec.title, status: rec.status,
    companyName: company ? company.name : '', companyPhone: company ? company.contactPhone : '',
    typeName: type ? type.name : '', data: rec.data,
    issuedAt: rec.publishedAt || rec.createdAt, version: rec.version
  });
}

function publicBattery(ctx, res, token) {
  const rec = db.list('batteries').find((x) => x.qrToken === token);
  if (!rec) return util.fail(res, '电池二维码不存在', 200, 404);
  const product = rec.productId ? db.get('products', rec.productId) : null;
  const company = rec.companyId ? db.get('companies', rec.companyId) : null;
  return util.ok(res, {
    gtin: rec.gtin, batch: rec.batch, serial: rec.serial,
    productName: product ? product.name : '', model: product ? product.model : (rec.cellModel || ''),
    capacity: rec.capacity, voltage: rec.voltage, weightKg: rec.weightKg, category: rec.category,
    cellModel: rec.cellModel, companyName: company ? company.name : '',
    dynamic: rec.dynamic || {}, createdAt: rec.createdAt
  });
}

// ==================== 路由分发 ====================
async function apiHandler(req, res, ctx) {
  const p = ctx.path || '/';
  const m = ctx.method;

  const isPublic = p === '/auth/login' || p.startsWith('/public/') || p === '/qr' || p === '/health';
  let user = null;
  if (!isPublic) {
    user = auth.getSessionUser(req);
    if (!user) return util.fail(res, '登录已过期，请重新登录', 200, 40100);
  }
  ctx.user = user;
  ctx.ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

  // 登录 / 会话
  if (m === 'POST' && p === '/auth/login') {
    const { mobile, username, upwd } = ctx.body || {};
    const ident = username || mobile;
    if (!ident || !upwd) return util.fail(res, '请输入账号和密码');
    const u = db.list('users').find((x) => (x.username === ident || x.mobile === ident) && x.status !== 'disabled');
    if (!u || !util.verifyPassword(upwd, u.passwordHash)) return util.fail(res, '账号或密码有误');
    const token = auth.createSession(u.id);
    return util.ok(res, { token, user: auth.publicUser(u) });
  }
  if (m === 'POST' && p === '/auth/logout') return util.ok(res, { ok: true });
  if (m === 'GET' && p === '/auth/me') return util.ok(res, auth.publicUser(user));
  if (m === 'PUT' && p === '/auth/profile') {
    const data = ctx.body || {};
    Object.assign(user, util.pick(data, ['name', 'mobile', 'email']));
    await db.persist(['users']);
    return util.ok(res, auth.publicUser(user));
  }
  if (m === 'PUT' && p === '/auth/profile/password') {
    const { oldPassword, newPassword } = ctx.body || {};
    if (!util.verifyPassword(oldPassword, user.passwordHash)) return util.fail(res, '原密码不正确');
    if (!newPassword || String(newPassword).length < 6) return util.fail(res, '新密码至少 6 位');
    user.passwordHash = util.hashPassword(newPassword);
    await db.persist(['users']);
    return util.ok(res, { ok: true });
  }

  // 二维码图片（公开）
  if (m === 'GET' && p === '/qr') {
    const text = ctx.query.text || '';
    const size = Math.min(1000, Math.max(80, parseInt(ctx.query.size || '400', 10) || 400));
    const buf = await qrBuffer(text, size);
    if (!buf) return util.fail(res, '二维码生成失败', 500);
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' });
    return res.end(buf);
  }
  if (m === 'GET' && p === '/health') return util.ok(res, { ok: true, storage: db.storageType() });

  // 公开数据
  let mp = match('/public/report/:token', p);
  if (mp && m === 'GET') return publicReport(ctx, res, mp.token);
  mp = match('/public/battery/:token', p);
  if (mp && m === 'GET') return publicBattery(ctx, res, mp.token);

  // 工作台
  if (m === 'GET' && p === '/dashboard') return dashboard(ctx, res);

  // 报告业务
  if (m === 'POST' && p === '/reports/generate') return reportGenerate(ctx, res);
  if (m === 'POST' && p === '/reports/batch') return reportBatch(ctx, res);
  mp = match('/reports/:id/publish', p);
  if (mp && m === 'POST') return reportPublish(ctx, res, mp.id);
  mp = match('/reports/:id/void', p);
  if (mp && m === 'POST') return reportVoid(ctx, res, mp.id);
  if (m === 'GET' && p === '/statistics/reports') return reportStatistics(ctx, res);

  // 电池业务
  if (m === 'POST' && p === '/batteries/generate-serials') return batteryGenerateSerials(ctx, res);
  mp = match('/batteries/:id/dynamic', p);
  if (mp && m === 'PUT') return batteryDynamic(ctx, res, mp.id);
  if (m === 'GET' && p === '/batteries/statistics') return batteryStatistics(ctx, res);

  // 平台专用集合（超级管理员）
  const platformCols = ['companies', 'reportTemplates'];
  const firstSeg = p.split('/').filter(Boolean)[0];
  if (platformCols.includes(firstSeg) && !user.isSuperAdmin) {
    return util.fail(res, '无权访问', 200, 403);
  }

  // ===== 通用 CRUD =====
  const seg = p.split('/').filter(Boolean);
  if (seg.length >= 1) {
    const collection = seg[0];
    if (CRUD[collection]) {
      const opts = CRUD[collection];
      if (seg.length === 1) {
        if (m === 'GET') return listHandler(collection, opts)(ctx, res);
        if (m === 'POST') return createHandler(collection, opts)(ctx, res);
      } else if (seg.length === 2) {
        const id = decodeURIComponent(seg[1]);
        if (m === 'GET') return getHandler(collection)(ctx, res, id);
        if (m === 'PUT') return updateHandler(collection)(ctx, res, id);
        if (m === 'DELETE') return deleteHandler(collection)(ctx, res, id);
      }
    }
  }

  return util.fail(res, '接口不存在: ' + m + ' ' + p, 200, 404);
}

module.exports = { apiHandler };
