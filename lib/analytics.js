'use strict';
const db = require('./db');
const util = require('./util');

// ===== 报告运营分析：按时间范围统计报告产出、交付时效、收入与销售回款 =====
const STATUS_LABEL = { draft: '草稿', pending: '待审核', published: '已签发', void: '已作废' };

function dayStr(iso) { return String(iso || '').slice(0, 10); }
// 本地日期 → YYYY-MM-DD
function localDay(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function validRange(query) {
  const d = new Date(); d.setDate(d.getDate() - 29);
  const today = localDay(new Date());
  let from = String(query.from || localDay(d));
  let to = String(query.to || today);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) from = localDay(d);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) to = today;
  if (from > to) { const t = from; from = to; to = t; }
  // 数据长期保留：单次最多查询 3 年，超过 92 天时趋势按月汇总
  if ((new Date(to) - new Date(from)) / 86400000 > 1096) return { error: '时间范围最多 3 年，请缩小后重试' };
  return { from, to, monthly: (new Date(to) - new Date(from)) / 86400000 > 92 };
}
const inRange = (iso, r) => { const s = dayStr(iso); return s >= r.from && s <= r.to; };
const sum = (arr, key) => Math.round(arr.reduce((s, x) => s + (Number(x[key]) || 0), 0) * 100) / 100;
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

function build(query, scope) {
  const r = validRange(query);
  if (r.error) return r;
  const pick = (col) => db.list(col).filter((x) => scope.companyId ? x.companyId === scope.companyId : true);
  const all = pick('reports');
  const created = all.filter((x) => inRange(x.createdAt, r));                       // 范围内生成的报告
  const publishedInRange = all.filter((x) => inRange(x.publishedAt, r));           // 范围内签发的报告
  const typeName = (id) => { const t = db.get('reportTypes', id); return t ? t.name : '其他'; };
  const customerName = (id) => { const c = db.get('customers', id); return c ? c.name : (id || '未关联客户'); };

  // ---- 产出与时效 ----
  const done = publishedInRange.filter((x) => x.dueDate && x.publishedAt);
  const onTime = done.filter((x) => dayStr(x.publishedAt) <= x.dueDate);
  const voided = created.filter((x) => x.status === 'void');
  const avgCycle = created.length ? Math.round(created.reduce((s, x) => s + (Number(x.cycleDays) || 0), 0) / created.length * 10) / 10 : 0;

  // ---- 趋势（92 天以内按天，更长的范围按月）----
  const trend = [];
  const idx = {};
  for (let t = new Date(r.from + 'T00:00:00'), guard = 0; localDay(t) <= r.to && guard < 1200; t.setDate(t.getDate() + 1), guard++) {
    const key = r.monthly ? localDay(t).slice(0, 7) : localDay(t);
    if (idx[key] === undefined) { idx[key] = trend.length; trend.push({ date: key, created: 0, published: 0 }); }
  }
  const keyOf = (iso) => (r.monthly ? String(iso || '').slice(0, 7) : dayStr(iso));
  for (const x of created) { const i = idx[keyOf(x.createdAt)]; if (i != null) trend[i].created++; }
  for (const x of publishedInRange) { const i = idx[keyOf(x.publishedAt)]; if (i != null) trend[i].published++; }

  // ---- 按类型 ----
  const byType = {};
  for (const x of created) {
    const n = typeName(x.typeId);
    byType[n] = byType[n] || { type: n, count: 0, published: 0, voided: 0, fee: 0, cycleDays: 0, onTime: 0, due: 0 };
    const b = byType[n];
    b.count++; b.fee += Number(x.fee) || 0; b.cycleDays += Number(x.cycleDays) || 0;
    if (x.status === 'published') b.published++;
    if (x.status === 'void') b.voided++;
    if (x.status === 'published' && x.dueDate && x.publishedAt) { b.due++; if (dayStr(x.publishedAt) <= x.dueDate) b.onTime++; }
  }
  const typeList = Object.values(byType).map((b) => Object.assign(b, {
    fee: Math.round(b.fee * 100) / 100, publishRate: pct(b.published, b.count), onTimeRate: pct(b.onTime, b.due),
    avgCycle: b.count ? Math.round(b.cycleDays / b.count * 10) / 10 : 0
  })).sort((a, b) => b.count - a.count);

  // ---- 按客户（前 10）----
  const byCust = {};
  for (const x of created) {
    const id = x.customerId || '';
    byCust[id] = byCust[id] || { customerId: id, customer: customerName(id), count: 0, published: 0, fee: 0 };
    byCust[id].count++; byCust[id].fee += Number(x.fee) || 0;
    if (x.status === 'published') byCust[id].published++;
  }
  const topCustomers = Object.values(byCust).map((c) => Object.assign(c, { fee: Math.round(c.fee * 100) / 100 })).sort((a, b) => b.count - a.count).slice(0, 10);

  // ---- 流程现状（全部报告，不按时间范围）----
  const funnel = {};
  for (const x of all) funnel[x.status] = (funnel[x.status] || 0) + 1;

  // ---- 销售 / 财务 ----
  const quotations = pick('quotations').filter((x) => inRange(x.createdAt, r));
  const won = quotations.filter((x) => x.status === 'accepted' || x.status === 'done');
  const payments = pick('payments');
  const payables = pick('payables');
  const sales = {
    quotations: quotations.length, sent: quotations.filter((x) => ['sent', 'accepted', 'done'].includes(x.status)).length,
    won: won.length, winRate: pct(won.length, quotations.filter((x) => ['accepted', 'done', 'rejected', 'expired'].includes(x.status)).length),
    quotedAmount: sum(quotations, 'grandTotal'), wonAmount: sum(won, 'grandTotal'),
    collected: sum(payments.filter((x) => x.status === 'paid' && inRange(x.createdAt, r)), 'amount'),
    outstanding: sum(payments.filter((x) => x.status !== 'paid'), 'amount'),
    payable: sum(payables.filter((x) => x.status !== 'paid'), 'amount')
  };

  // ---- 工程与护照 ----
  const today = localDay(new Date());
  const cases = pick('cases');
  const overdueReports = all.filter((x) => x.status !== 'published' && x.status !== 'void' && x.dueDate && x.dueDate < today)
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))
    .map((x) => ({ id: x.id, no: x.no, title: x.title, status: x.status, dueDate: x.dueDate, type: typeName(x.typeId), customer: customerName(x.customerId), daysOverdue: Math.round((new Date(today) - new Date(x.dueDate)) / 86400000) }));
  const passports = pick('euPassports');
  const engineering = {
    cases: cases.filter((x) => inRange(x.createdAt, r)).length,
    casesDone: cases.filter((x) => x.finishedAt && inRange(x.finishedAt, r)).length,
    casesOverdue: cases.filter((x) => x.status !== 'done' && x.deadline && x.deadline < today).length,
    overdueReports: overdueReports.length,
    passports: passports.length, passportsActive: passports.filter((x) => x.status === 'active').length,
    passportsRegistered: passports.filter((x) => x.registryState === 'registered').length
  };

  return {
    from: r.from, to: r.to, monthly: !!r.monthly, generatedAt: util.nowISO(),
    kpis: {
      created: created.length, published: publishedInRange.length, voided: voided.length,
      voidRate: pct(voided.length, created.length), onTimeRate: pct(onTime.length, done.length), dueChecked: done.length,
      avgCycleDays: avgCycle, feeTotal: sum(created, 'fee'),
      avgFee: created.length ? Math.round(sum(created, 'fee') / created.length * 100) / 100 : 0,
      expedited: created.filter((x) => x.urgency === 'expedited').length
    },
    trend, byType: typeList, topCustomers, funnel,
    funnelLabels: STATUS_LABEL, sales, engineering, overdueReports: overdueReports.slice(0, 20)
  };
}

async function handle(ctx, res, h) {
  const p = ctx.path, m = ctx.method;
  if (p !== '/analytics/overview' && p !== '/analytics/export') return;
  if (m !== 'GET') return;
  const scope = ctx.user.isSuperAdmin ? { companyId: ctx.query.companyId || '' } : { companyId: ctx.user.companyId };
  const data = build(ctx.query, scope);
  if (data.error) return util.fail(res, data.error);

  if (p === '/analytics/export') {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [];
    lines.push('报告运营分析,' + data.from + ' 至 ' + data.to);
    lines.push('');
    lines.push('指标,数值');
    const K = data.kpis;
    lines.push(q('生成报告数') + ',' + K.created, q('签发报告数') + ',' + K.published, q('作废报告数') + ',' + K.voided,
      q('作废率(%)') + ',' + K.voidRate, q('准时签发率(%)') + ',' + K.onTimeRate, q('平均计划周期(天)') + ',' + K.avgCycleDays,
      q('报告费用合计(元)') + ',' + K.feeTotal, q('平均单份费用(元)') + ',' + K.avgFee, q('加急报告数') + ',' + K.expedited);
    lines.push('');
    lines.push(data.monthly ? '月份,生成,签发' : '日期,生成,签发');
    for (const x of data.trend) lines.push(x.date + ',' + x.created + ',' + x.published);
    lines.push('');
    lines.push('报告类型,生成,已签发,已作废,费用合计(元),平均周期(天),准时签发率(%)');
    for (const x of data.byType) lines.push([q(x.type), x.count, x.published, x.voided, x.fee, x.avgCycle, x.onTimeRate].join(','));
    lines.push('');
    lines.push('客户,报告数,已签发,费用合计(元)');
    for (const x of data.topCustomers) lines.push([q(x.customer), x.count, x.published, x.fee].join(','));
    lines.push('');
    lines.push('超期未交报告,报告编号,客户,类型,应交日期,超期天数');
    for (const x of data.overdueReports) lines.push([q(x.title), q(x.no), q(x.customer), q(x.type), q(x.dueDate), x.daysOverdue].join(','));
    const csv = '\uFEFF' + lines.join('\r\n');
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="report-analytics-' + data.from + '_' + data.to + '.csv"' });
    return res.end(csv);
  }
  return util.ok(res, data);
}

module.exports = { handle };
