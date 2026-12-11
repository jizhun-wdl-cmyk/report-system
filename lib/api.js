'use strict';
const db = require('./db');
const auth = require('./auth');
const util = require('./util');

const QR = (() => { try { return require('qrcode'); } catch (e) { return null; } })();
const EU = require('./eu-passport-schema');
const I18N = require('./eu-passport-i18n');
const DPP = require('./eu-dpp-semantic');
const REG = require('./dpp-registry');
const MKT = require('./market');
const ANA = require('./analytics');
const TR = require('./translations');
const AI = require('./ai');
const NT = require('./notify');

const CRUD = {
  companies: { search: ['name', 'code', 'contactName', 'contactPhone'] },
  reportTemplates: { search: ['name', 'scope'] },
  euPassports: { search: ['no', 'productName', 'gtin', 'serial'], no: 'EU', sort: 'updatedAt_desc' },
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

const NO_ALIAS = { AJ: 'case', BJ: 'quotation', BG: 'report', EU: 'euPassport', HT: 'contract', SK: 'payment', YF: 'payable', FP: 'invoice' };
function nextNo(companyId, bizKey, fallbackPrefix) {
  const cfgs = db.list('numberConfigs');
  const cfg = cfgs.find((c) => c.companyId === companyId && c.bizType === bizKey)
    || cfgs.find((c) => c.companyId === companyId && c.bizType === NO_ALIAS[bizKey]);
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

// ===== 报价费用 / 周期 / 报告计费 =====
function computeQuotation(rec) {
  const items = Array.isArray(rec.items) ? rec.items.filter((x) => x && x.name) : [];
  let total = 0, maxCycle = 0;
  for (const it of items) {
    total += (Number(it.qty) || 0) * (Number(it.unitPrice != null ? it.unitPrice : it.price) || 0);
    maxCycle = Math.max(maxCycle, Number(it.cycleDays != null ? it.cycleDays : it.days) || 0);
  }
  rec.totalAmount = Math.round(total * 100) / 100;
  rec.cycleDays = maxCycle;
  const exp = rec.urgency === 'expedited';
  rec.expediteFee = exp ? (Number(rec.expediteFee) || Math.round(rec.totalAmount * 0.3)) : 0;
  rec.deliveryDays = exp ? Math.max(1, Math.ceil(maxCycle / 2)) : maxCycle;
  rec.grandTotal = Math.round((rec.totalAmount + rec.expediteFee) * 100) / 100;
  if (!rec.validUntil) {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    rec.validUntil = d.toISOString().slice(0, 10);
  }
}

function reportCosting(type, urgency) {
  const t = type || {};
  const exp = urgency === 'expedited';
  const baseFee = Number(t.defaultFee) || 0;
  const baseCycle = Number(t.defaultCycleDays) || 0;
  const fee = exp ? (Number(t.expeditedFee) || Math.round(baseFee * 1.5)) : baseFee;
  const cycleDays = exp ? (Number(t.expeditedCycleDays) || Math.max(1, Math.ceil(baseCycle / 2))) : baseCycle;
  const due = new Date();
  due.setDate(due.getDate() + cycleDays);
  return { fee, cycleDays, dueDate: cycleDays ? due.toISOString().slice(0, 10) : '', urgency: exp ? 'expedited' : 'standard' };
}

const STATUS_FLOW = {
  quotations: { draft: ['pending', 'sent'], pending: ['sent', 'rejected'], sent: ['accepted', 'rejected', 'expired'], accepted: ['done'], rejected: ['draft'], expired: ['draft'] },
  contracts: { active: ['done', 'void'], done: [], void: [] },
  cases: { unassigned: ['in_progress', 'done'], in_progress: ['done'], done: [] },
  samples: { received: ['testing', 'done'], testing: ['done'], done: [] },
  payments: { unpaid: ['paid'], paid: [] },
  payables: { unpaid: ['paid'], paid: [] },
  invoices: { pending: ['issued'], issued: [] },
  reports: { draft: ['pending', 'void'], pending: ['draft', 'published', 'void'], published: ['void'], void: [] }
};
const STATUS_LABEL = { draft: '草稿', pending: '待审核', sent: '已发送', accepted: '已接受', rejected: '已驳回', expired: '已过期', done: '已完成', void: '已作废', active: '进行中', published: '已签发', unpaid: '待收款', paid: '已收款', issued: '已开票', unassigned: '待分配', in_progress: '进行中', received: '已收样', testing: '检测中' };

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
    if (!rec.status) {
      if (['quotations', 'contracts', 'invoices'].includes(collection)) rec.status = 'draft';
      else if (['customers', 'suppliers', 'products'].includes(collection)) rec.status = 'active';
    }
    if (collection === 'users' && rec.password) { rec.passwordHash = util.hashPassword(rec.password); }
    delete rec.password;
    if (opts.no && !rec.no) rec.no = nextNo(companyId, opts.no, opts.no);
    if (collection === 'quotations') computeQuotation(rec);
    if (collection === 'reports' && !rec.fee && rec.typeId) Object.assign(rec, reportCosting(db.get('reportTypes', rec.typeId), rec.urgency));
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
    if (collection === 'quotations') computeQuotation(rec);
    if (collection === 'cases' && data.status === 'done' && rec.status !== 'done') rec.finishedAt = util.nowISO();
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

function sendHtml(res, html) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  return res.end(html);
}

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// 欧盟符合性声明（DoC）HTML —— 可打印为 PDF
function euDocHtml(list, lang, base) {
  const t = (k) => esc(I18N.translate(lang, k));
  const L = I18N.T[lang] || I18N.T.en;
  const rows = list.map((r) => {
    const d = r.data || {};
    const kv = (k, v) => (v ? `<tr><td style="width:40%;color:#555">${k}</td><td>${esc(v)}</td></tr>` : '');
    return `<section class="doc">
      <h2>${t('passportTitle')} — ${esc(r.productName)}</h2>
      <p class="ref">ESPR (EU) 2024/1781 Art. 13(6)(b) &amp; Annex XIII · Battery Regulation (EU) 2023/1542 Art. 7, Art. 77</p>
      <table>
        ${kv(t('productName'), r.productName)}${kv(t('gtin'), r.gtin)}${kv('Serial', r.serial)}
        ${kv(t('manufacturerName'), d.manufacturerName)}${kv(t('manufacturerAddress'), d.manufacturerAddress)}
        ${kv(t('batteryCategory'), d.batteryCategory)}${kv(t('capacityKwh'), d.capacityKwh)}${kv(t('chemistry'), d.chemistry)}
        ${kv(t('ceMark'), d.ceMark === 'yes' ? 'CE ✓' : d.ceMark)}${kv(t('reachCompliant'), d.reachCompliant)}${kv(t('rohsCompliant'), d.rohsCompliant)}
        ${kv(t('unNumber'), d.unNumber)}
      </table>
      <p class="small">${t('collectionUrl')}: ${esc(d.collectionUrl || '-')}</p>
      <p class="small">${t('complianceDocUrl')}: ${esc(d.complianceDocUrl || '-')}</p>
      <p class="small">Passport: ${esc(base + '/p/eu/' + r.qrToken)} · QR: ${esc(base + '/api/qr?text=' + encodeURIComponent(base + '/p/eu/' + r.qrToken))}</p>
      <table class="sign"><tr><td>${esc(r.issuedAt ? String(r.issuedAt).slice(0, 10) : '')}<br><br>Place, date</td><td><br><br>Name, function, signature</td></tr></table>
    </section>`;
  }).join('');
  return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><title>EU Declaration of Conformity</title>
  <style>body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:36px;font-size:13px}h1{font-size:20px;border-bottom:2px solid #111;padding-bottom:8px}.ref{color:#555;font-size:12px}table{border-collapse:collapse;width:100%;margin:10px 0}td{border-bottom:1px solid #ddd;padding:6px 4px;vertical-align:top}.small{font-size:11px;color:#444;word-break:break-all}.doc{page-break-after:always}.sign td{width:50%;border:none;padding-top:24px}h2{font-size:15px}</style></head>
  <body><h1>EU Declaration of Conformity — Battery Digital Product Passport</h1>
  <p>The economic operator declares that the battery passport information below has been prepared in accordance with Regulation (EU) 2024/1781 (ESPR) Annex XIII and Regulation (EU) 2023/1542 (Battery Regulation). This document supports the digital product passport; it does not replace registration in the official EU DPP registry.</p>
  ${rows || '<p>No active passport.</p>'}</body></html>`;
}

// ==================== 特殊业务接口 ====================

function dashboard(ctx, res) {
  const mine = (col) => db.list(col).filter((x) => ctx.user.isSuperAdmin || x.companyId === ctx.user.companyId);
  const cnt = (col) => mine(col).length;
  const recent = mine('reports').sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 8);
  const today = util.nowISO().slice(0, 10);
  const month = today.slice(0, 7);
  const quotations = mine('quotations');
  const reports = mine('reports');
  const sum = (arr, key) => Math.round(arr.reduce((s, x) => s + (Number(x[key]) || 0), 0) * 100) / 100;
  const monthQuotations = quotations.filter((x) => (x.createdAt || '').slice(0, 7) === month);
  return util.ok(res, {
    counts: {
      reports: reports.length, cases: cnt('cases'), customers: cnt('customers'),
      batteries: cnt('batteries'), payments: cnt('payments'), quotations: quotations.length,
      euPassports: cnt('euPassports')
    },
    todos: {
      pendingQuotations: quotations.filter((x) => x.status === 'pending' || x.status === 'sent').length,
      draftReports: reports.filter((x) => x.status === 'draft' || x.status === 'pending').length,
      overdueCases: mine('cases').filter((x) => x.status !== 'done' && x.deadline && x.deadline < today).length,
      overdueReports: reports.filter((x) => x.status !== 'published' && x.status !== 'void' && x.dueDate && x.dueDate < today).length
    },
    finance: {
      monthQuotationTotal: sum(monthQuotations, 'grandTotal'),
      acceptedTotal: sum(quotations.filter((x) => x.status === 'accepted' || x.status === 'done'), 'grandTotal'),
      reportFeeTotal: sum(reports, 'fee'), collected: sum(mine('payments').filter((x) => x.status === 'paid'), 'amount'),
      payable: sum(mine('payables').filter((x) => x.status === 'unpaid'), 'amount')
    },
    recentReports: recent
  });
}

async function reportGenerate(ctx, res) {
  const { typeId, data, urgency, caseId, quotationId } = ctx.body || {};
  if (!typeId || !data) return util.fail(res, '缺少报告类型或内容');
  const type = db.get('reportTypes', typeId);
  if (!type) return util.fail(res, '报告类型不存在');
  const companyId = ctx.user.companyId;
  const cost = reportCosting(type, urgency);
  const rec = {
    id: util.uid('rep'), companyId, no: nextNo(companyId, 'report', 'BG'),
    title: (data.title || type.name || '检测报告'), typeId,
    customerId: data.customerId || '', productId: data.productId || '', caseId: caseId || '', quotationId: quotationId || '',
    status: 'draft', data, qrToken: util.token(16), version: 1,
    fee: cost.fee, cycleDays: cost.cycleDays, dueDate: cost.dueDate, urgency: cost.urgency,
    history: [{ at: util.nowISO(), action: 'create', by: ctx.user.name || ctx.user.username }],
    createdAt: util.nowISO(), updatedAt: util.nowISO()
  };
  db.coll('reports').push(rec);
  await db.persist(['reports']);
  log(ctx, 'generate', '生成报告 ' + rec.no + '（费用 ' + cost.fee + '，周期 ' + cost.cycleDays + ' 天）');
  return util.ok(res, rec);
}

function reportTransition(ctx, res, id, action) {
  const rec = db.get('reports', id);
  if (!rec) return util.fail(res, '报告不存在');
  const next = { submit: 'pending', publish: 'published', void: 'void' }[action];
  const allowed = (STATUS_FLOW.reports[rec.status] || []).includes(next);
  if (!allowed) return util.fail(res, '当前状态「' + (STATUS_LABEL[rec.status] || rec.status) + '」不能执行该操作');
  if (action === 'publish' && typeRequiredMissing(rec).length) return util.fail(res, '报告必填项未填写完整，不能签发');
  rec.status = next;
  if (action === 'publish') rec.publishedAt = util.nowISO();
  rec.updatedAt = util.nowISO();
  rec.history = (rec.history || []).concat([{ at: util.nowISO(), action, by: ctx.user.name || ctx.user.username }]);
  db.persist(['reports']);
  log(ctx, action, '报告 ' + rec.no + ' → ' + (STATUS_LABEL[next] || next));
  // 签发后自动通知客户（在后台发送，不耽误签发操作）
  if (action === 'publish' && rec.companyId) {
    NT.notifyReport(rec, { base: ctx.base, trigger: 'auto', by: ctx.user.name || ctx.user.username })
      .then((out) => { const n = out.filter((x) => x.ok).length; if (n) log(ctx, 'notify-auto', '报告 ' + rec.no + '：已自动通知客户 ' + n + ' 个渠道'); })
      .catch((e) => console.error('[notify] 自动通知失败:', e.message));
  }
  return util.ok(res, rec);
}

function typeRequiredMissing(rec) {
  const type = db.get('reportTypes', rec.typeId);
  if (!type) return [];
  return (type.fields || []).filter((f) => f.required && !(rec.data || {})[f.key]).map((f) => f.label);
}

// ===== 通用状态流转（报价 / 案件 / 样品 / 收付款 / 发票 / 合同）=====
function statusTransition(ctx, res, collection, id) {
  if (!STATUS_FLOW[collection]) return util.fail(res, '该业务不支持状态流转');
  const rec = db.get(collection, id);
  if (!rec) return util.fail(res, '记录不存在');
  const next = (ctx.body || {}).status;
  if (!next) return util.fail(res, '缺少目标状态');
  if (next !== rec.status && !(STATUS_FLOW[collection][rec.status] || []).includes(next)) {
    return util.fail(res, '不能从「' + (STATUS_LABEL[rec.status] || rec.status) + '」变更为「' + (STATUS_LABEL[next] || next) + '」');
  }
  const old = rec.status;
  rec.status = next;
  if (collection === 'quotations' && next === 'accepted') rec.acceptedAt = util.nowISO();
  if (collection === 'cases' && next === 'done') rec.finishedAt = util.nowISO();
  if (collection === 'quotations') computeQuotation(rec);
  rec.updatedAt = util.nowISO();
  db.persist([collection]);
  log(ctx, 'status', collection + ' ' + (rec.no || id) + ': ' + old + ' → ' + next);
  return util.ok(res, rec);
}

async function reportBatch(ctx, res) {
  const { typeId, rows } = ctx.body || {};
  if (!typeId || !Array.isArray(rows) || !rows.length) return util.fail(res, '缺少类型或批量数据');
  const type = db.get('reportTypes', typeId);
  if (!type) return util.fail(res, '报告类型不存在');
  const companyId = ctx.user.companyId;
  const cost = reportCosting(type, ctx.body.urgency);
  const created = [];
  for (const data of rows) {
    const rec = {
      id: util.uid('rep'), companyId, no: nextNo(companyId, 'report', 'BG'),
      title: (data.title || type.name || '检测报告'), typeId,
      customerId: data.customerId || '', productId: data.productId || '', status: 'draft',
      data, qrToken: util.token(16), version: 1, createdAt: util.nowISO(), updatedAt: util.nowISO(),
      fee: cost.fee, cycleDays: cost.cycleDays, dueDate: cost.dueDate, urgency: cost.urgency,
      history: [{ at: util.nowISO(), action: 'create', by: ctx.user.name || ctx.user.username }]
    };
    db.coll('reports').push(rec);
    created.push(rec);
  }
  await db.persist(['reports']);
  log(ctx, 'batch', '批量生成报告 ' + created.length + ' 份');
  return util.ok(res, created);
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

function publicBattery(ctx, res, token, headers) {
  const rec = db.list('batteries').find((x) => x.qrToken === token);
  if (!rec) return util.fail(res, '电池二维码不存在', 200, 404);
  const product = rec.productId ? db.get('products', rec.productId) : null;
  const company = rec.companyId ? db.get('companies', rec.companyId) : null;
  // 二维码翻译库：按扫码手机语言返回界面文案与字段值译文
  const tr = TR.publicPack(rec.companyId, ctx.query.lang, (headers || {})['accept-language'] || '');
  const tv = (text) => (text && tr.values[text]) || text;
  return util.ok(res, {
    gtin: rec.gtin, batch: rec.batch, serial: rec.serial,
    productName: tv(product ? product.name : ''), model: tv(product ? product.model : (rec.cellModel || '')),
    capacity: rec.capacity, voltage: rec.voltage, weightKg: rec.weightKg, category: rec.category,
    cellModel: tv(rec.cellModel), companyName: tv(company ? company.name : ''),
    dynamic: rec.dynamic || {}, createdAt: rec.createdAt,
    tr
  });
}

// ==================== 欧盟登记册（DPP Registry）====================
const REG_LABEL = { none: '未登记', processing: '登记处理中', registered: '已登记', failed: '登记未通过', error: '登记处理异常' };
function regState(rec) {
  const r = rec.registry;
  if (!r || !r.taskId) return 'none';
  if (r.status === 'COMPLETED') return r.outcome === 'SUCCEEDED' ? 'registered' : 'failed';
  if (r.status === 'ERROR') return 'error';
  return 'processing';
}
// 客户（电池厂商）名称：护照登记在其名下
function customerName(id) {
  if (!id) return '';
  const c = db.get('customers', id);
  return (c && c.name) || '';
}
// 查询登记册任务并写回护照（尽力而为，失败不影响已受理的登记）
async function pullRegistry(rec) {
  try {
    const detail = await REG.task(rec.companyId, rec.customerId, rec.registry.taskId);
    Object.assign(rec.registry, REG.summarize(rec.registry, detail));
    rec.registry.warnings = rec.registry.warnings || [];
    if (rec.registry.status === 'COMPLETED') {
      try { rec.registry.items = REG.itemEvidence(await REG.taskItems(rec.companyId, rec.customerId, rec.registry.taskId)); } catch (e) { /* 逐项证据可选 */ }
    }
    rec.registryState = regState(rec);
    rec.registry.lastError = '';
  } catch (e) { rec.registry.lastError = e.message; }
}
// 提交登记：每份护照用其所属客户（电池厂商）的服务账号提交，护照登记在该客户名下；
// 按「客户 + 产品子组」分别提交（登记册单次提交 1–100 条，原子处理）
async function registrySubmit(ctx, res, recs) {
  const user = ctx.user;
  if (!user.companyId) return util.fail(res, '平台管理员没有所属公司，请用公司账号提交欧盟登记');
  const skipped = [];
  const groups = {};
  for (const rec of recs) {
    const info = { id: rec.id, no: rec.no, productName: rec.productName };
    if (!rec.customerId) {
      skipped.push(Object.assign(info, { reason: '护照未关联客户（电池厂商）：欧盟登记必须登记在电池厂商名下，请先在护照「标识」页选择客户' }));
      continue;
    }
    let cfg;
    try { cfg = REG.prepare(user.companyId, rec.customerId); }
    catch (e) { skipped.push(Object.assign(info, { reason: '客户「' + customerName(rec.customerId) + '」' + e.message })); continue; }
    const built = DPP.buildDpp(rec, { baseUrl: cfg.publicBaseUrl, registrantIdentity: cfg.registrantIdentity });
    if (built.error) { skipped.push(Object.assign(info, { reason: built.error })); continue; }
    if (rec.status !== 'active') { skipped.push(Object.assign(info, { reason: '护照尚未签发' })); continue; }
    if (!built.ok) {
      skipped.push(Object.assign(info, { reason: '还有 ' + built.missing.length + ' 项登记册必填数据未填写：' + built.missing.slice(0, 3).map((x) => x.label).join('、') + (built.missing.length > 3 ? ' 等' : ''), missing: built.missing }));
      continue;
    }
    const key = rec.customerId + '|' + built.subgroup;
    (groups[key] = groups[key] || []).push({ rec, built, cfg });
  }
  // 每份护照单独提交：登记册对一次提交是原子处理（任一份不合格则整份提交不登记），分开提交可避免相互影响
  const tasks = [];
  const failed = [];
  for (const key of Object.keys(groups)) {
    const sub = groups[key][0].built.subgroup;
    const name = customerName(groups[key][0].rec.customerId);
    for (const x of groups[key]) {
      try {
        const ack = await REG.submit(user.companyId, x.rec.customerId, [DPP.submissionItem(x.rec, x.cfg.publicBaseUrl)], sub);
        x.rec.registry = Object.assign(REG.summarize(ack), { env: x.cfg.env, customerId: x.rec.customerId, customerName: name, upi: x.built.doc.uniqueProductIdentifier, warnings: x.built.warnings });
        x.rec.registryState = 'processing';
        x.rec.updatedAt = util.nowISO();
        await pullRegistry(x.rec);
        tasks.push({ subGroup: sub, taskId: ack.taskId, correlationId: ack.correlationId || '', count: 1, no: x.rec.no, productName: x.rec.productName, customerId: x.rec.customerId, customerName: name, status: x.rec.registry.status || '', outcome: x.rec.registry.outcome || '', outcomeMessage: x.rec.registry.outcomeMessage || '' });
      } catch (e) {
        failed.push({ subGroup: sub, count: 1, no: x.rec.no, productName: x.rec.productName, message: e.message, status: e.status || null, correlationId: e.correlationId || '' });
      }
    }
  }
  if (Object.keys(groups).length) await db.persist(['euPassports']);
  log(ctx, 'registry-submit', '提交欧盟登记册：受理 ' + tasks.reduce((s, t) => s + t.count, 0) + ' 份，跳过 ' + skipped.length + ' 份，失败 ' + failed.reduce((s, t) => s + t.count, 0) + ' 份');
  return util.ok(res, { submitted: tasks.reduce((s, t) => s + t.count, 0), tasks, failed, skipped, states: REG_LABEL });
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
  // 对外访问地址：用于拼接报告验证链接（通知客户、数字链接）
  ctx.base = (req.headers['x-forwarded-proto'] || 'http') + '://' + (req.headers['x-forwarded-host'] || req.headers.host || 'localhost');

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
  if (m === 'GET' && p === '/my/company') {
    const c = user.companyId ? db.get('companies', user.companyId) : null;
    return util.ok(res, c || {});
  }
  if (m === 'PUT' && p === '/my/company') {
    if (!user.companyId) return util.fail(res, '平台管理员请在「公司管理」中维护公司信息');
    if (!auth.hasPerm(user, 'setting')) return util.fail(res, '无权修改公司信息', 200, 403);
    const c = db.get('companies', user.companyId);
    if (!c) return util.fail(res, '公司不存在');
    const data = ctx.body || {};
    Object.assign(c, util.pick(data, ['name', 'shortName', 'enName', 'code', 'address', 'enAddress', 'contactName', 'contactPhone', 'email', 'logoUrl']));
    c.updatedAt = util.nowISO();
    await db.persist(['companies']);
    log(ctx, 'update', 'companies: ' + c.name);
    return util.ok(res, c);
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
  if (mp && m === 'GET') return publicBattery(ctx, res, mp.token, req.headers);

  // ===== 渠道市场 / 运营分析 / 二维码翻译库 / AI 报告助手（均在通用 CRUD 之前匹配）=====
  const extCtx = { match, log };
  await MKT.handle(ctx, res, extCtx); if (res.writableEnded) return;
  await ANA.handle(ctx, res, extCtx); if (res.writableEnded) return;
  await TR.handle(ctx, res, extCtx); if (res.writableEnded) return;
  await AI.handle(ctx, res, extCtx); if (res.writableEnded) return;
  await NT.handle(ctx, res, extCtx); if (res.writableEnded) return;

  // 工作台
  if (m === 'GET' && p === '/dashboard') return dashboard(ctx, res);

  // 报告业务
  if (m === 'POST' && p === '/reports/generate') return reportGenerate(ctx, res);
  if (m === 'POST' && p === '/reports/batch') return reportBatch(ctx, res);
  mp = match('/reports/:id/submit', p); if (mp && m === 'POST') return reportTransition(ctx, res, mp.id, 'submit');
  mp = match('/reports/:id/publish', p); if (mp && m === 'POST') return reportTransition(ctx, res, mp.id, 'publish');
  mp = match('/reports/:id/void', p); if (mp && m === 'POST') return reportTransition(ctx, res, mp.id, 'void');
  if (m === 'GET' && p === '/statistics/reports') return reportStatistics(ctx, res);
  mp = match('/:collection/:id/status', p);
  if (mp && m === 'POST' && STATUS_FLOW[mp.collection]) return statusTransition(ctx, res, mp.collection, mp.id);

  // ===== 欧盟电池二维码护照（ESPR 2024/1781 附件XIII）=====
  const base = (req.headers['x-forwarded-proto'] || 'http') + '://' + (req.headers['x-forwarded-host'] || req.headers.host || 'localhost');
  const euView = (rec) => Object.assign({}, rec, { qrUrl: base + '/p/eu/' + rec.qrToken, completion: rec.completion || EU.completion(rec.data), registryState: regState(rec), customerId: rec.customerId || '', customerName: customerName(rec.customerId) });
  const euScope = (arr) => arr.filter((x) => ctx.user.isSuperAdmin || x.companyId === ctx.user.companyId);
  const euMissing = (data) => EU.SECTIONS.flatMap((s) => s.fields.filter((f) => f.req && !EU.isFilled(data[f.k])).map((f) => f.label));

  if (m === 'GET' && p === '/eu-passports/schema') {
    return util.ok(res, { sections: EU.SECTIONS, langs: I18N.LANGS, requiredTotal: EU.completion({}).required });
  }
  if (m === 'POST' && p === '/eu-passports') {
    const b = ctx.body || {};
    if (!EU.isFilled(b.productName)) return util.fail(res, '请填写产品名称');
    const data = b.data || {};
    data.productName = data.productName || b.productName;
    if (b.gtin && !data.gtin) data.gtin = b.gtin;
    const rec = {
      id: util.uid('eup'), companyId: ctx.user.isSuperAdmin ? (b.companyId || null) : ctx.user.companyId,
      customerId: b.customerId || '', no: nextNo(ctx.user.companyId, 'euPassport', 'EU'), productName: b.productName, gtin: b.gtin || '', serial: b.serial || '',
      batteryId: b.batteryId || '', industry: data.industry || '', data, status: 'draft', version: 1,
      qrToken: util.token(16), qrUrl: '', completion: EU.completion(data), scans: [], history: [],
      createdAt: util.nowISO(), updatedAt: util.nowISO()
    };
    rec.qrUrl = base + '/p/eu/' + rec.qrToken;
    db.coll('euPassports').push(rec);
    await db.persist(['euPassports']);
    log(ctx, 'create', '创建欧盟电池护照 ' + rec.no);
    return util.ok(res, euView(rec));
  }
  mp = match('/eu-passports/export', p);
  if (mp && m === 'GET') {
    const list = euScope(db.list('euPassports')).filter((x) => x.status === 'active');
    const payload = {
      exportedAt: util.nowISO(), regulation: 'ESPR (EU) 2024/1781 Annex XIII; Battery Regulation (EU) 2023/1542 Art. 77',
      count: list.length,
      passports: list.map((x) => ({
        passportId: x.id, identifier: x.gtin, serial: x.serial, product: x.productName, status: x.status, version: x.version,
        issuedAt: x.issuedAt, lastUpdated: x.updatedAt, resolverUrl: base + '/p/eu/' + x.qrToken, qrUrl: x.qrUrl,
        requiredFields: x.completion, missingFields: euMissing(x.data), data: EU.publicValues(x.data)
      }))
    };
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="eu-dpp-registry-export.json"' });
    return res.end(JSON.stringify(payload, null, 2));
  }
  mp = match('/eu-passports/:id/doc', p);
  if (mp && m === 'GET') {
    const rec = db.get('euPassports', mp.id);
    if (!rec) return util.fail(res, '护照不存在');
    return sendHtml(res, euDocHtml([rec], ctx.query.lang || 'en', base));
  }
  if (m === 'GET' && p === '/eu-passports/docs') {
    const list = euScope(db.list('euPassports')).filter((x) => x.status === 'active');
    return sendHtml(res, euDocHtml(list, ctx.query.lang || 'en', base));
  }
  // 机器可读护照数据（登记册按护照地址读取；浏览器打开同一地址看到的是 26 语言护照页）
  mp = match('/public/eu-dpp/:token', p);
  if (mp && m === 'GET') {
    const rec = db.list('euPassports').find((x) => x.qrToken === mp.token);
    if (!rec || rec.status === 'draft') {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ code: 404, message: '护照不存在或尚未签发 / Passport not found or not issued' }));
    }
    const cfg = REG.effective(rec.companyId, rec.customerId);
    const built = DPP.buildDpp(rec, { baseUrl: cfg.publicBaseUrl || base, registrantIdentity: cfg.registrantIdentity });
    if (built.error) {
      res.writeHead(422, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ code: 422, message: built.error }));
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60',
      'X-DPP-Registry-Ready': built.ok ? 'true' : 'false', 'X-DPP-Missing-Fields': String(built.missing.length)
    });
    return res.end(JSON.stringify(built.doc, null, 2));
  }
  mp = match('/public/eu/:token/confirm', p);
  if (mp && m === 'POST') {
    const rec = db.list('euPassports').find((x) => x.qrToken === mp.token);
    if (!rec) return util.fail(res, '护照不存在', 200, 404);
    const b = ctx.body || {};
    const entry = { at: util.nowISO(), country: String(b.country || 'OTHER').slice(0, 8).toUpperCase(), lang: I18N.normalizeLang(b.lang), city: String(b.city || '').slice(0, 40) };
    rec.scans = (rec.scans || []).concat([entry]).slice(-500);
    rec.updatedAt = util.nowISO();
    db.persist(['euPassports']);
    return util.ok(res, { ok: true, confirmed: entry, total: rec.scans.length, countryName: I18N.countryName(entry.country, entry.lang) });
  }
  mp = match('/public/eu/:token', p);
  if (mp && m === 'GET') {
    const rec = db.list('euPassports').find((x) => x.qrToken === mp.token);
    if (!rec) return util.fail(res, '护照不存在或二维码无效', 200, 404);
    const lang = I18N.normalizeLang(ctx.query.lang);
    const company = rec.companyId ? db.get('companies', rec.companyId) : null;
    const values = EU.publicValues(rec.data);
    const labeled = {};
    for (const k of Object.keys(values)) labeled[k] = I18N.T[lang][k] || I18N.T.en[k] || (EU.ALL_FIELDS[k] ? EU.ALL_FIELDS[k].label : k);
    return util.ok(res, {
      no: rec.no, productName: rec.productName, gtin: rec.gtin, serial: rec.serial, status: rec.status, version: rec.version,
      issuedAt: rec.issuedAt, updatedAt: rec.updatedAt, qrUrl: base + '/p/eu/' + rec.qrToken,
      companyName: company ? company.name : '', companyAddress: company ? company.address : '', companyPhone: company ? company.contactPhone : '',
      completion: rec.completion || EU.completion(rec.data), values, labels: labeled,
      sections: EU.SECTIONS.map((s) => ({ id: s.id, title: I18N.translate(lang, s.id), ref: s.ref || '', fields: s.fields.filter((f) => EU.isFilled(values[f.k])).map((f) => ({ k: f.k, v: values[f.k], unit: f.unit || '' })) })),
      i18n: I18N.T[lang], lang, scans: (rec.scans || []).slice(-20).map((s) => ({ ...s, countryName: I18N.countryName(s.country, lang) }))
    });
  }
  mp = match('/eu-passports/:id/issue', p);
  if (mp && m === 'POST') {
    const rec = db.get('euPassports', mp.id);
    if (!rec) return util.fail(res, '护照不存在');
    const missing = euMissing(rec.data);
    rec.missingFields = missing;
    rec.status = 'active';
    rec.issuedAt = util.nowISO();
    rec.version = (rec.version || 1) + (rec.issuedAt ? 1 : 0);
    rec.completion = EU.completion(rec.data);
    rec.history = (rec.history || []).concat([{ at: util.nowISO(), action: 'issue', by: ctx.user.name || ctx.user.username, missing: missing.length }]);
    rec.updatedAt = util.nowISO();
    db.persist(['euPassports']);
    log(ctx, 'issue', '签发欧盟电池护照 ' + rec.no + (missing.length ? '（缺 ' + missing.length + ' 项）' : ''));
    return util.ok(res, Object.assign(euView(rec), { missingFields: missing }));
  }
  mp = match('/eu-passports/:id/archive', p);
  if (mp && m === 'POST') {
    const rec = db.get('euPassports', mp.id);
    if (!rec) return util.fail(res, '护照不存在');
    rec.status = 'archived'; rec.updatedAt = util.nowISO();
    db.persist(['euPassports']);
    log(ctx, 'archive', '归档欧盟电池护照 ' + rec.no);
    return util.ok(res, euView(rec));
  }
  // 护照更新：合并 data 并重新计算完成度
  mp = match('/eu-passports/:id', p);
  if (mp && m === 'PUT') {
    const rec = db.get('euPassports', mp.id);
    if (!rec) return util.fail(res, '护照不存在');
    const b = ctx.body || {};
    if (b.productName) rec.productName = b.productName;
    if (b.gtin != null) rec.gtin = b.gtin;
    if (b.serial != null) rec.serial = b.serial;
    if (b.batteryId != null) rec.batteryId = b.batteryId;
    if (b.customerId !== undefined) rec.customerId = b.customerId || '';
    if (b.data) rec.data = Object.assign({}, rec.data || {}, b.data);
    rec.completion = EU.completion(rec.data);
    rec.industry = rec.data.industry || rec.industry;
    rec.updatedAt = util.nowISO();
    db.persist(['euPassports']);
    return util.ok(res, euView(rec));
  }
  // ===== 欧盟登记册（DPP Registry）：提交登记、跟踪结果 =====
  const dppBuild = (rec, c) => DPP.buildDpp(rec, { baseUrl: c.publicBaseUrl, registrantIdentity: c.registrantIdentity });

  // 各客户的登记配置状态：登记设置按客户（电池厂商）分别保存服务账号
  if (m === 'GET' && p === '/dpp-registry/overview') {
    const base = REG.view(user.companyId, '');
    return util.ok(res, { build: base.build, publicBaseUrl: base.publicBaseUrl, env: base.env, customers: user.companyId ? REG.customerStatuses(user.companyId) : [], states: REG_LABEL });
  }
  if (m === 'GET' && p === '/dpp-registry/config') return util.ok(res, Object.assign(REG.view(user.companyId, ctx.query.customerId || ''), { states: REG_LABEL }));
  if (m === 'PUT' && p === '/dpp-registry/config') {
    if (!user.companyId) return util.fail(res, '平台管理员没有所属公司，请用公司账号设置欧盟登记');
    if (!auth.hasPerm(user, 'setting')) return util.fail(res, '无权修改欧盟登记设置', 200, 403);
    try {
      const cid = (ctx.body || {}).customerId || '';
      if (cid && !db.get('customers', cid)) return util.fail(res, '客户不存在，请刷新页面后重试');
      const v = await REG.save(user.companyId, cid, ctx.body || {});
      log(ctx, 'update', '欧盟登记设置（环境 ' + v.env + (cid ? '，客户：' + customerName(cid) : '') + '）');
      return util.ok(res, v);
    } catch (e) { return util.fail(res, e.message); }
  }
  if (m === 'POST' && p === '/dpp-registry/test') {
    let r;
    try { r = await REG.testConnection(user.companyId, (ctx.body || {}).customerId || ''); } catch (e) { r = { ok: false, message: e.message }; }
    log(ctx, 'registry-test', '测试欧盟登记册连接：' + (r.ok ? '成功' : r.message));
    return util.ok(res, r);
  }
  mp = match('/eu-passports/:id/dpp', p);
  if (mp && m === 'GET') {
    const rec = db.get('euPassports', mp.id);
    if (!rec) return util.fail(res, '护照不存在');
    const cfg = REG.effective(rec.companyId, rec.customerId);
    const built = dppBuild(rec, cfg);
    return util.ok(res, {
      ok: built.ok, subgroup: built.subgroup, error: built.error || '', doc: built.doc, missing: built.missing, warnings: built.warnings,
      upi: built.doc ? built.doc.uniqueProductIdentifier : '', customerId: rec.customerId || '', customerName: customerName(rec.customerId),
      configComplete: REG.complete(cfg), registryState: regState(rec), registry: rec.registry || null,
      no: rec.no, productName: rec.productName,
      registryStates: REG_LABEL
    });
  }
  mp = match('/eu-passports/:id/registry-submit', p);
  if (mp && m === 'POST') {
    const rec = db.get('euPassports', mp.id);
    if (!rec) return util.fail(res, '护照不存在');
    return registrySubmit(ctx, res, [rec]);
  }
  if (m === 'POST' && p === '/eu-passports/registry-submit') {
    const ids = Array.isArray((ctx.body || {}).ids) ? ctx.body.ids : [];
    const recs = ids.map((id) => db.get('euPassports', id)).filter((x) => x && (user.isSuperAdmin || x.companyId === user.companyId));
    return registrySubmit(ctx, res, recs);
  }
  mp = match('/eu-passports/:id/registry-refresh', p);
  if (mp && m === 'POST') {
    const rec = db.get('euPassports', mp.id);
    if (!rec) return util.fail(res, '护照不存在');
    if (!rec.registry || !rec.registry.taskId) return util.fail(res, '该护照尚未提交登记');
    await pullRegistry(rec);
    await db.persist(['euPassports']);
    return util.ok(res, Object.assign(euView(rec), { registryStates: REG_LABEL }));
  }

  if (m === 'GET' && p === '/eu-passports') {
    const list = euScope(db.list('euPassports')).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .map((x) => Object.assign(euView(x), { data: undefined }));
    return util.ok(res, { list, total: list.length, page: 1, pageSize: 200 });
  }
  mp = match('/eu-passports/:id', p);
  if (mp && m === 'GET') {
    const rec = db.get('euPassports', mp.id);
    if (!rec) return util.fail(res, '护照不存在');
    return util.ok(res, euView(rec));
  }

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
