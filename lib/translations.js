'use strict';
const db = require('./db');
const auth = require('./auth');
const util = require('./util');
const EU = require('./eu-passport-i18n');

// ===== 二维码翻译库：二维码公开页的界面文案与字段值的多语言译文 =====
// 记录：{ id, companyId, lang, ns: 'ui' | 'value', key, text, updatedAt }
//   ui    —— 公开页的固定文案（标题、字段名、按钮），key 为文案键
//   value —— 业务数据本身（产品名称、型号、分类代码等），key 为原文

const UI_KEYS = [
  ['title', '页面标题'], ['demo', '演示说明'], ['product', '产品'], ['model', '型号'], ['cell', '电芯型号'],
  ['gtin', 'GTIN'], ['batch', '批次'], ['serial', '序列号'], ['capacity', '容量'], ['voltage', '电压'],
  ['weight', '重量'], ['category', '分类'], ['op', '经济运营商'], ['status', '状态'],
  ['soh', '健康度'], ['soc', '电量'], ['cycles', '循环次数'], ['updated', '最近更新'], ['link', 'GS1 数字链接']
];

// 系统自带的基础译文（没有在翻译库里维护的语言，界面文案显示英文）
const BUILTIN = {
  en: { title: 'Battery Digital Product Passport', product: 'Product', model: 'Model', gtin: 'GTIN', batch: 'Batch', serial: 'Serial Number', capacity: 'Capacity', voltage: 'Voltage', weight: 'Weight', category: 'Category', cell: 'Cell Model', op: 'Economic Operator', status: 'Status', soh: 'State of Health', soc: 'State of Charge', cycles: 'Cycle Count', updated: 'Last Updated', link: 'GS1 Digital Link', demo: 'Compliance demo — not an official EU Registry record' },
  zh: { title: '电池数字产品护照', product: '产品', model: '型号', gtin: 'GTIN', batch: '批次', serial: '序列号', capacity: '容量', voltage: '电压', weight: '重量', category: '分类', cell: '电芯型号', op: '经济运营商', status: '状态', soh: '健康度', soc: '电量', cycles: '循环次数', updated: '最近更新', link: 'GS1 数字链接', demo: '合规演示 — 非欧盟注册中心官方记录' },
  de: { title: 'Digitaler Produktpass für Batterien', product: 'Produkt', model: 'Modell', gtin: 'GTIN', batch: 'Charge', serial: 'Seriennummer', capacity: 'Kapazität', voltage: 'Spannung', weight: 'Gewicht', category: 'Kategorie', cell: 'Zellmodell', op: 'Wirtschaftsakteur', status: 'Status', soh: 'Gesundheitszustand', soc: 'Ladezustand', cycles: 'Zyklen', updated: 'Zuletzt aktualisiert', link: 'GS1 Digital Link', demo: 'Konformitätsdemo — kein offizieller EU-Register-Eintrag' },
  fr: { title: 'Passeport numérique de produit batterie', product: 'Produit', model: 'Modèle', gtin: 'GTIN', batch: 'Lot', serial: 'Numéro de série', capacity: 'Capacité', voltage: 'Tension', weight: 'Poids', category: 'Catégorie', cell: 'Modèle de cellule', op: 'Opérateur économique', status: 'Statut', soh: 'État de santé', soc: 'État de charge', cycles: 'Cycles', updated: 'Dernière mise à jour', link: 'Lien numérique GS1', demo: 'Démo de conformité — pas un enregistrement officiel UE' }
};

const CATEGORY_LABEL = { portable: '便携式', lmt: '轻型交通工具', industrial: '工业电池', ev: '电动汽车电池' };
const STATUS_LABEL = { in_stock: '在库', in_use: '使用中', recycled: '已回收', unknown: '未知' };

function langName(code) {
  const hit = EU.LANGS.find((x) => x[0] === code);
  if (hit) return hit[2];
  const names = { ja: 'Japanese', ko: 'Korean', ar: 'Arabic', tr: 'Turkish', th: 'Thai', vi: 'Vietnamese', id: 'Indonesian' };
  return names[code] || code.toUpperCase();
}

// 公开页上会出现的业务原文：产品、电芯、公司名称、分类与状态代码
function sourceValues(companyId) {
  const out = [];
  const seen = new Set();
  const add = (text, from, label) => {
    text = String(text == null ? '' : text).trim();
    if (!text || seen.has(text)) return;
    seen.add(text);
    out.push({ key: text, from, label: label || text });
  };
  const mine = (col) => db.list(col).filter((x) => x.companyId === companyId);
  for (const p of mine('products')) { add(p.name, '产品名称'); add(p.model, '产品型号'); add(p.category, '产品类别'); }
  for (const c of mine('cells')) { add(c.model, '电芯型号'); add(c.chemistry, '电芯体系'); add(c.manufacturer, '电芯制造商'); }
  for (const b of mine('batteries')) {
    add('category:' + b.category, '电池分类代码', CATEGORY_LABEL[b.category] || b.category);
    if (b.dynamic && b.dynamic.status) add('status:' + b.dynamic.status, '电池状态代码', STATUS_LABEL[b.dynamic.status] || b.dynamic.status);
  }
  const company = db.get('companies', companyId);
  if (company) add(company.name, '公司名称');
  return out;
}

function companyOf(ctx, res) {
  if (!ctx.user.companyId) { util.fail(res, '平台管理员没有所属公司，请用公司账号维护翻译库'); return ''; }
  return ctx.user.companyId;
}

// 某公司可选的语言及覆盖率
function languages(companyId) {
  const rows = db.list('translations').filter((x) => x.companyId === companyId);
  const enabled = db.list('batteryLanguages').filter((x) => x.companyId === companyId && x.enabled !== false).map((x) => x.code);
  const sv = sourceValues(companyId);
  const codes = [];
  const push = (c) => { c = String(c || '').toLowerCase(); if (c && !codes.includes(c)) codes.push(c); };
  enabled.forEach(push); rows.forEach((x) => push(x.lang));
  EU.LANGS.forEach((x) => push(x[0]));            // 护照支持的全部语言都可以维护译文
  Object.keys(BUILTIN).forEach(push);
  // 有系统自带译文的语言排在前面，其余按语言名排序
  codes.sort((a, b) => ((BUILTIN[b] ? 1 : 0) - (BUILTIN[a] ? 1 : 0)) || langName(a).localeCompare(langName(b)));
  return codes.map((code) => {
    const uiDone = UI_KEYS.filter(([k]) => rows.some((x) => x.lang === code && x.ns === 'ui' && x.key === k && x.text)).length;
    const valueDone = sv.filter((s) => rows.some((x) => x.lang === code && x.ns === 'value' && x.key === s.key && x.text)).length;
    const total = UI_KEYS.length + sv.length, done = uiDone + valueDone;
    return { code, name: langName(code), builtIn: !!BUILTIN[code], enabled: enabled.includes(code), uiDone, uiTotal: UI_KEYS.length, valueDone, valueTotal: sv.length, done, total, pct: total ? Math.round(done / total * 100) : 100 };
  });
}

function publicPack(companyId, wantLang, acceptLanguage) {
  const langs = languages(companyId).filter((x) => x.builtIn || x.done > 0);
  const codes = langs.map((x) => x.code);
  let lang = String(wantLang || '').toLowerCase();
  if (!codes.includes(lang)) {
    // 按扫码手机的系统语言选择；没有对应译文的语言显示英文
    const prefer = String(acceptLanguage || '').split(',').map((x) => x.split(';')[0].trim().toLowerCase()).filter(Boolean);
    lang = 'en';
    for (const l of prefer) { const c = l.split('-')[0]; if (codes.includes(c)) { lang = c; break; } if (codes.includes(l)) { lang = l; break; } }
  }
  const ui = Object.assign({}, BUILTIN.en, BUILTIN[lang] || {});
  const values = {};
  for (const r of db.list('translations')) {
    if (r.companyId !== companyId || r.lang !== lang || !r.text) continue;
    if (r.ns === 'ui') ui[r.key] = r.text; else values[r.key] = r.text;
  }
  return { lang, langs: codes, ui, values };
}

async function handle(ctx, res, h) {
  const { match, log } = h;
  const p = ctx.path, m = ctx.method;
  if (p !== '/translations' && !p.startsWith('/translations/')) return;
  const companyId = companyOf(ctx, res);
  if (!companyId) return;

  if (m === 'GET' && (p === '/translations/meta' || p === '/translations')) {
    const sample = db.list('batteries').find((x) => x.companyId === companyId && x.qrToken && /^[a-f0-9]+$/i.test(x.qrToken));
    const meta = { langs: languages(companyId), uiKeys: UI_KEYS.map(([key, label]) => ({ key, label, en: BUILTIN.en[key] })), sourceValues: sourceValues(companyId), sampleToken: sample ? sample.qrToken : '' };
    if (p === '/translations/meta') return util.ok(res, meta);
    let rows = db.list('translations').filter((x) => x.companyId === companyId);
    const lang = String(ctx.query.lang || '').toLowerCase();
    const ns = String(ctx.query.ns || '');
    if (lang) rows = rows.filter((x) => x.lang === lang);
    if (ns) rows = rows.filter((x) => x.ns === ns);
    return util.ok(res, { list: rows, total: rows.length, langs: meta.langs, uiKeys: meta.uiKeys, sourceValues: meta.sourceValues });
  }

  // 批量保存：[{lang, ns, key, text}]，译文留空表示删除该条
  if (m === 'PUT' && p === '/translations') {
    if (!auth.hasPerm(ctx.user, 'battery')) return util.fail(res, '无权修改翻译库', 200, 403);
    const items = Array.isArray((ctx.body || {}).items) ? ctx.body.items : [];
    if (!items.length) return util.fail(res, '没有要保存的译文');
    const arr = db.coll('translations');
    let saved = 0, removed = 0;
    for (const it of items) {
      const lang = String(it.lang || '').toLowerCase().trim(), ns = it.ns === 'ui' ? 'ui' : (it.ns === 'value' ? 'value' : '');
      const key = String(it.key || '').trim(), text = String(it.text || '').trim();
      if (!lang || !ns || !key || lang.length > 16 || key.length > 500 || text.length > 2000) continue;
      const rec = arr.find((x) => x.companyId === companyId && x.lang === lang && x.ns === ns && x.key === key);
      if (!text) { if (rec) { arr.splice(arr.indexOf(rec), 1); removed++; } continue; }
      if (rec) { rec.text = text; rec.updatedAt = util.nowISO(); }
      else arr.push({ id: util.uid('tr'), companyId, lang, ns, key, text, updatedAt: util.nowISO() });
      saved++;
    }
    await db.persist(['translations']);
    log(ctx, 'update', '二维码翻译库：保存 ' + saved + ' 条' + (removed ? '，删除 ' + removed + ' 条' : ''));
    return util.ok(res, { saved, removed, langs: languages(companyId) });
  }

  if (m === 'DELETE' && p === '/translations') {
    if (!auth.hasPerm(ctx.user, 'battery')) return util.fail(res, '无权修改翻译库', 200, 403);
    const lang = String(ctx.query.lang || '').toLowerCase();
    if (!lang) return util.fail(res, '缺少语言');
    const arr = db.coll('translations');
    let removed = 0;
    for (let i = arr.length - 1; i >= 0; i--) {
      if (arr[i].companyId === companyId && arr[i].lang === lang) { arr.splice(i, 1); removed++; }
    }
    await db.persist(['translations']);
    log(ctx, 'delete', '二维码翻译库：清空 ' + lang + ' 的 ' + removed + ' 条译文');
    return util.ok(res, { removed, langs: languages(companyId) });
  }

  if (m === 'GET' && p === '/translations/export') {
    const lang = String(ctx.query.lang || '').toLowerCase();
    if (!lang) return util.fail(res, '缺少语言');
    const entries = db.list('translations').filter((x) => x.companyId === companyId && x.lang === lang).map((x) => ({ ns: x.ns, key: x.key, text: x.text }));
    const payload = { format: 'qr-translation-library', version: 1, lang, exportedAt: util.nowISO(), entries };
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="qr-translations-' + lang + '.json"' });
    return res.end(JSON.stringify(payload, null, 2));
  }

  // 导入：接受本系统导出的文件（{lang, entries}），或直接给 {items: [...]}
  if (m === 'POST' && p === '/translations/import') {
    if (!auth.hasPerm(ctx.user, 'battery')) return util.fail(res, '无权修改翻译库', 200, 403);
    const b = ctx.body || {};
    const lang = String(b.lang || '').toLowerCase().trim();
    const raw = Array.isArray(b) ? b : (Array.isArray(b.items) ? b.items : (Array.isArray(b.entries) ? b.entries : null));
    if (!raw || !raw.length) return util.fail(res, '文件里没有译文');
    if (!lang) return util.fail(res, '文件里缺少语言');
    const items = raw.map((x) => ({ lang, ns: x.ns, key: x.key, text: x.text }));
    const arr = db.coll('translations');
    let imported = 0;
    for (const it of items) {
      const ns = it.ns === 'ui' ? 'ui' : (it.ns === 'value' ? 'value' : '');
      const key = String(it.key || '').trim(), text = String(it.text || '').trim();
      if (!ns || !key || !text) continue;
      const rec = arr.find((x) => x.companyId === companyId && x.lang === lang && x.ns === ns && x.key === key);
      if (rec) rec.text = text; else arr.push({ id: util.uid('tr'), companyId, lang, ns, key, text, updatedAt: util.nowISO() });
      imported++;
    }
    await db.persist(['translations']);
    log(ctx, 'import', '二维码翻译库：导入 ' + lang + ' 的 ' + imported + ' 条译文');
    return util.ok(res, { imported, skipped: items.length - imported, langs: languages(companyId) });
  }

  return util.fail(res, '接口不存在: ' + m + ' ' + p, 200, 404);
}

module.exports = { handle, publicPack, sourceValues, UI_KEYS };
