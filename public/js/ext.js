'use strict';

/* ============================================================
 * 扩展模块页面：渠道市场大厅 / 报告运营分析 / 二维码翻译库 / AI 报告助手
 * 由 app.js 的 renderView() 调用 extRoute() 识别路由，extView() 生成页面
 * ============================================================ */

const EXT_TITLE = { market: '渠道市场大厅', analytics: '报告运营分析', translations: '二维码翻译库', ai: 'AI 报告助手', notify: '通知管理' };
function extRoute(h) { return !!(EXT_TITLE[h.top] && (h.key === '' || ['offers', 'needs', 'leads', 'assistant', 'settings', 'logs'].includes(h.key))); }

async function extView(h) {
  const crumb = EXT_TITLE[h.top];
  let html = '';
  try {
    if (h.top === 'market') html = await extMarketHtml(h.key);
    else if (h.top === 'analytics') html = await extAnalyticsHtml();
    else if (h.top === 'translations') html = await extTranslationsHtml();
    else if (h.top === 'notify') html = h.key === 'logs' ? await extNotifyLogsHtml() : await extNotifySettingsHtml();
    else html = await extAiHtml();
  } catch (e) { html = `<div class="empty">${esc(e.message)}</div>`; }
  // 通知记录的表格在页面插入后再加载
  if (h.top === 'notify' && h.key === 'logs') setTimeout(() => extNlRender().catch((e) => toast(e.message, 'error')), 0);
  return { crumb, html };
}

/* ==================== 渠道市场大厅 ==================== */
const _mk = { kind: 'offer', dir: 'received', cat: '', q: '', mine: false, cats: [] };
const MK_STATUS = { active: ['已上架', 'green'], offline: ['已下架', 'gray'], open: ['进行中', 'blue'], closed: ['已关闭', 'gray'], pending: ['待处理', 'orange'], accepted: ['已接受', 'green'], rejected: ['已婉拒', 'gray'], done: ['已完成', 'blue'] };
function mkBadge(s, label) { const x = MK_STATUS[s] || [s, 'gray']; return `<span class="badge ${x[1]}">${esc(label || x[0])}</span>`; }
function mkCanWrite() { return !!API.user.companyId && hasPerm('sales'); }

async function extMarketHtml(key) {
  if (key === 'needs') _mk.kind = 'need'; else if (key === 'offers' || key === '') _mk.kind = 'offer';
  const [ov, cats] = await Promise.all([API.get('/market/overview').catch(() => ({})), API.get('/market/categories').catch(() => [])]);
  _mk.cats = cats || [];
  const cards = [['大厅供给', ov.offers], ['大厅需求', ov.needs], ['我收到的对接', ov.receivedPending], ['我发起的对接', ov.sent]].map((x) => `<div class="stat-card"><div class="num">${x[1] == null ? '-' : x[1]}</div><div class="lbl">${x[0]}</div></div>`).join('');
  const tab = (k, label) => `<button class="ext-tab${_mk.kind === k ? ' on' : ''}" onclick="extMkTab('${k}')">${label}</button>`;
  const catOpts = '<option value="">全部类别</option>' + _mk.cats.map((c) => `<option ${_mk.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
  return `
  <div class="cards">${cards}</div>
  <div class="panel">
    <div class="panel-head">
      <div class="title">渠道市场大厅</div>
      ${mkCanWrite() ? `<button class="btn sm" onclick="extMkNew()">${_mk.kind === 'need' ? '+ 发布需求' : '+ 发布供给'}</button>` : ''}
    </div>
    <div class="panel-body">
      <div class="ext-tabs">${tab('offer', '供给大厅')}${tab('need', '需求大厅')}${tab('leads', '对接记录')}</div>
      <div class="toolbar" id="mkToolbar"></div>
      <div id="mkList" class="ext-hint">加载中…</div>
      <div class="ext-hint" style="margin-top:12px">已上架的供给与需求对全部公司可见；下架后仅本公司可见。对接申请由对方公司确认后即建立合作联系。</div>
    </div>
  </div>`;
}

function extMkTab(kind) {
  _mk.kind = kind; _mk.cat = ''; _mk.q = '';
  go(kind === 'offer' ? 'market/offers' : (kind === 'need' ? 'market/needs' : 'market/leads'));
}

async function extMkRender() {
  const tb = document.getElementById('mkToolbar'), box = document.getElementById('mkList');
  if (!tb || !box) return;
  if (_mk.kind === 'leads') {
    tb.innerHTML = `<label class="ext-label">方向</label><select id="mkDir" onchange="_mk.dir=this.value;extMkRender()">
      <option value="received"${_mk.dir === 'received' ? ' selected' : ''}>我收到的</option><option value="sent"${_mk.dir === 'sent' ? ' selected' : ''}>我发起的</option></select>
      <button class="btn sm secondary" onclick="extMkRender()">刷新</button>`;
    const d = await API.get('/market/leads', { dir: _mk.dir });
    const rows = d.list || [];
    box.innerHTML = rows.length ? `<table><thead><tr><th>方向</th><th>对方公司</th><th>信息</th><th>留言</th><th>联系人</th><th>状态</th><th>更新时间</th><th>操作</th></tr></thead><tbody>${
      rows.map((x) => extMkLeadRow(x)).join('')}</tbody></table>` : '<div class="ext-hint">暂无对接记录</div>';
    return;
  }
  const plural = _mk.kind === 'need' ? 'needs' : 'offers';
  tb.innerHTML = `<input class="search" id="mkQ" placeholder="搜索标题、公司、地区" value="${esc(_mk.q)}" onkeydown="if(event.key==='Enter'){_mk.q=this.value;extMkRender()}" />
    <select id="mkCat" onchange="_mk.cat=this.value;extMkRender()">${'<option value="">全部类别</option>' + _mk.cats.map((c) => `<option${_mk.cat === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <button class="btn sm secondary" onclick="_mk.q=document.getElementById('mkQ').value;extMkRender()">搜索</button>
    <label class="ext-check"><input type="checkbox" id="mkMine" ${_mk.mine ? 'checked' : ''} onchange="_mk.mine=this.checked;extMkRender()" />只看本公司</label>
    <button class="btn sm secondary" onclick="extMkRender()">刷新</button>`;
  const params = { category: _mk.cat, q: _mk.q };
  if (_mk.mine) params.mine = '1';
  const d = await API.get('/market/' + plural, params);
  const rows = d.list || [];
  box.innerHTML = rows.length ? `<div class="ext-cards">${rows.map((x) => extMkCard(x)).join('')}</div>` : '<div class="ext-hint">暂无信息</div>';
}

function extMkCard(x) {
  const mine = !!API.user.companyId && x.companyId === API.user.companyId;
  const need = _mk.kind === 'need';
  const ops = [];
  if (mine) {
    ops.push(`<button class="btn sm secondary" onclick="extMkEdit('${x.id}')">编辑</button>`);
    const off = need ? x.status === 'closed' : x.status === 'offline';
    ops.push(`<button class="btn sm secondary" onclick="extMkStatus('${x.id}','${off ? (need ? 'open' : 'active') : (need ? 'closed' : 'offline')}')">${off ? (need ? '重新开放' : '上架') : (need ? '关闭' : '下架')}</button>`);
    ops.push(`<button class="btn sm danger" onclick="extMkDel('${x.id}')">删除</button>`);
  } else if (API.user.isSuperAdmin) {
    const off = need ? x.status === 'closed' : x.status === 'offline';
    ops.push(`<button class="btn sm secondary" onclick="extMkStatus('${x.id}','${off ? (need ? 'open' : 'active') : (need ? 'closed' : 'offline')}')">${off ? (need ? '重新开放' : '上架') : (need ? '关闭' : '下架')}</button>`);
    ops.push(`<button class="btn sm danger" onclick="extMkDel('${x.id}')">删除</button>`);
  } else {
    const open = need ? x.status === 'open' : x.status === 'active';
    ops.push(`<button class="btn sm"${open && mkCanWrite() ? '' : ' disabled'} onclick="extMkLead('${x.id}')">${need ? '我来承接' : '申请对接'}</button>`);
  }
  const status = (need ? x.status !== 'open' : x.status !== 'active') ? ' ' + mkBadge(x.status) : '';
  return `<div class="ext-card">
    <div class="ext-card-title">${esc(x.title)}${mine ? ' <span class="badge blue">本公司</span>' : ''}${status}</div>
    <div class="ext-meta"><span class="badge">${esc(x.category || '未分类')}</span>${x.region ? ' ' + esc(x.region) : ''}<span class="ext-company">${esc(x.companyName || '')}</span></div>
    ${need
      ? `<div class="ext-lines"><div><span>数量</span>${esc(x.quantity || '-')}</div><div><span>预算</span>${esc(x.budget || '面议')}</div><div><span>期限</span>${esc(x.deadline || '-')}</div></div>`
      : `<div class="ext-lines"><div><span>价格</span><b>${x.price == null ? '面议' : '¥ ' + fmtMoney(x.price)}</b>${x.price == null ? '' : ' / ' + esc(x.unit || '份')}</div><div><span>周期</span>${x.cycleDays == null ? '-' : esc(x.cycleDays) + ' 天'}</div></div>`}
    ${x.desc ? `<div class="ext-desc">${esc(x.desc)}</div>` : ''}
    <div class="ext-foot"><span>${esc(x.contactName || '')} ${esc(x.contactPhone || '')}</span><span class="ops">${ops.join('')}</span></div>
  </div>`;
}

function extMkLeadRow(x) {
  const received = !!API.user.companyId && x.targetCompanyId === API.user.companyId;
  const other = received ? x.companyName : x.targetCompanyName;
  const ops = [];
  if (received) {
    if (x.status === 'pending') ops.push(`<button class="btn sm" onclick="extMkLeadStatus('${x.id}','accepted')">接受</button><button class="btn sm secondary" onclick="extMkLeadStatus('${x.id}','rejected')">婉拒</button>`);
    if (x.status === 'accepted') ops.push(`<button class="btn sm" onclick="extMkLeadStatus('${x.id}','done')">标记完成</button>`);
  } else if (x.status === 'pending' && !API.user.isSuperAdmin) ops.push(`<button class="btn sm secondary" onclick="extMkLeadStatus('${x.id}','rejected')">撤销申请</button>`);
  const label = x.withdrawn ? '已撤销' : '';
  return `<tr>
    <td>${received ? '<span class="badge green">收到</span>' : '<span class="badge blue">发起</span>'}</td>
    <td>${esc(other)}</td>
    <td>${x.refType === 'need' ? '<span class="badge">需求</span>' : '<span class="badge">供给</span>'} ${esc(x.refTitle)}</td>
    <td style="max-width:260px">${esc(x.message || '-')}</td>
    <td>${esc(x.contactName || '')}<br /><span class="ext-muted">${esc(x.contactPhone || '')}</span></td>
    <td>${mkBadge(x.status, label)}</td>
    <td>${fmtDate(x.updatedAt || x.createdAt)}</td>
    <td><span class="ops">${ops.join('')}</span></td>
  </tr>`;
}

function mkField(label, inner, full) { return `<div class="form-item${full ? ' full' : ''}"><label>${label}</label>${inner}</div>`; }
function mkInput(id, label, val, attrs) { return mkField(label, `<input id="${id}" value="${esc(val == null ? '' : val)}" ${attrs || ''} />`); }

function extMkNew() {
  if (!mkCanWrite()) return toast('当前账号不能在市场发布信息', 'error');
  extMkForm(null);
}
async function extMkEdit(id) {
  const plural = _mk.kind === 'need' ? 'needs' : 'offers';
  try { extMkForm(await API.get('/market/' + plural + '/' + id)); } catch (e) { toast(e.message, 'error'); }
}

function extMkForm(x) {
  const need = _mk.kind === 'need';
  const v = x || {};
  const catOpts = '<option value="">请选择</option>' + _mk.cats.map((c) => `<option${v.category === c ? ' selected' : ''}>${esc(c)}</option>`).join('');
  let body = `<div class="form-grid">
    ${mkInput('mk_title', '标题 *', v.title, 'maxlength="80"')}
    ${mkField('类别 *', `<select id="mk_category">${catOpts}</select>`)}
    ${need
      ? mkInput('mk_quantity', '数量', v.quantity, 'placeholder="如：约 10 份/月"') + mkInput('mk_budget', '预算', v.budget, 'placeholder="如：面议 / 按份结算"') + mkInput('mk_deadline', '期限', v.deadline, 'placeholder="如：长期 / 2027-03-31"')
      : mkInput('mk_region', '地区', v.region, 'placeholder="如：东莞"') + mkInput('mk_price', '价格（元，留空为面议）', v.price, 'type="number" min="0"') + mkInput('mk_unit', '计价单位', v.unit || '份') + mkInput('mk_cycleDays', '周期（天）', v.cycleDays, 'type="number" min="0"')}
    ${mkInput('mk_contactName', '联系人 *', v.contactName || API.user.name || '', 'maxlength="60"')}
    ${mkInput('mk_contactPhone', '联系电话', v.contactPhone || API.user.mobile || '', 'maxlength="40"')}
    ${mkField('说明', `<textarea id="mk_desc" rows="4" maxlength="1000">${esc(v.desc || '')}</textarea>`, true)}
  </div>
  <div class="ext-hint">发布后对全部公司可见（联系人、电话会展示给其他公司）。</div>`;
  showModal((need ? '发布需求' : '发布供给') + (x ? '（修改）' : ''), body);
  const save = `<button class="btn" id="mkSaveBtn" onclick="extMkSave('${v.id || ''}')">保存</button>`;
  const foot = document.querySelector('.modal-body');
  if (foot) foot.insertAdjacentHTML('beforeend', `<div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px"><button class="btn secondary" onclick="closeModal()">取消</button>${save}</div>`);
}

async function extMkSave(id) {
  const need = _mk.kind === 'need';
  const val = (k) => { const el = document.getElementById(k); return el ? el.value.trim() : ''; };
  const body = {
    title: val('mk_title'), category: val('mk_category'), contactName: val('mk_contactName'), contactPhone: val('mk_contactPhone'), desc: val('mk_desc')
  };
  if (need) Object.assign(body, { quantity: val('mk_quantity'), budget: val('mk_budget'), deadline: val('mk_deadline') });
  else Object.assign(body, { region: val('mk_region'), price: val('mk_price'), unit: val('mk_unit'), cycleDays: val('mk_cycleDays') });
  const plural = need ? 'needs' : 'offers';
  const r = id ? await API.put('/market/' + plural + '/' + id, body) : await API.post('/market/' + plural, body);
  closeModal();
  toast((need ? '需求' : '供给') + '「' + r.title + '」已保存');
  extMkRender();
  extMkRefreshCards();
}

async function extMkRefreshCards() {
  try {
    const ov = await API.get('/market/overview');
    const vals = [ov.offers, ov.needs, ov.receivedPending, ov.sent];
    document.querySelectorAll('.cards .stat-card .num').forEach((el, i) => { if (vals[i] != null) el.textContent = vals[i]; });
  } catch (e) { /* 概览刷新失败不影响列表 */ }
}

async function extMkStatus(id, next) {
  const plural = _mk.kind === 'need' ? 'needs' : 'offers';
  const r = await API.post('/market/' + plural + '/' + id + '/status', { status: next });
  toast('「' + r.title + '」已' + (MK_STATUS[next] || [next])[0]);
  extMkRender();
  extMkRefreshCards();
}

async function extMkDel(id) {
  if (!confirm('确认删除这条信息？删除后不可恢复。')) return;
  const plural = _mk.kind === 'need' ? 'needs' : 'offers';
  await API.del('/market/' + plural + '/' + id);
  toast('已删除');
  extMkRender();
  extMkRefreshCards();
}

async function extMkLead(refId) {
  if (!mkCanWrite()) return;
  const plural = _mk.kind === 'need' ? 'needs' : 'offers';
  const x = await API.get('/market/' + plural + '/' + refId);
  showModal((x.status === 'open' || x.status === 'active') ? (_mk.kind === 'need' ? '承接需求' : '申请对接') : '该信息已下架或关闭',
    `<div class="ext-hint" style="margin-bottom:12px">${esc(x.companyName)} · ${esc(x.title)}</div>
    <div class="form-grid">
      ${mkInput('mk_lead_name', '联系人', API.user.name || '', 'maxlength="60"')}
      ${mkInput('mk_lead_phone', '联系电话 *', API.user.mobile || '', 'maxlength="40"')}
      ${mkField('留言', `<textarea id="mk_msg" rows="4" maxlength="1000" placeholder="说明合作意向、需要的服务或可提供的资源"></textarea>`, true)}
    </div>
    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px"><button class="btn secondary" onclick="closeModal()">取消</button><button class="btn" id="mkLeadBtn" onclick="extMkLeadSend('${refId}')">提交申请</button></div>`);
}

async function extMkLeadSend(refId) {
  const val = (k) => { const el = document.getElementById(k); return el ? el.value.trim() : ''; };
  await API.post('/market/leads', { refType: _mk.kind, refId, message: val('mk_msg'), contactName: val('mk_lead_name'), contactPhone: val('mk_lead_phone') });
  closeModal();
  toast('对接申请已发送，对方确认后即可联系');
  _mk.kind = 'leads'; _mk.dir = 'sent';
  go('market/leads');
}

async function extMkLeadStatus(id, next) {
  const r = await API.post('/market/leads/' + id + '/status', { status: next });
  toast(r.withdrawn ? '已撤销申请' : '已' + (MK_STATUS[next] || [next])[0]);
  extMkRender();
  extMkRefreshCards();
}

/* ==================== 报告运营分析 ==================== */
const _ana = { from: '', to: '', data: null };
function anaDay(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function anaSetRange(days) {
  const to = new Date(), from = new Date(); from.setDate(from.getDate() - (days - 1));
  _ana.from = anaDay(from); _ana.to = anaDay(to);
  extAnaLoad();
}

async function extAnalyticsHtml() {
  const to = new Date(), from = new Date(); from.setDate(from.getDate() - 29);
  _ana.from = anaDay(from); _ana.to = anaDay(to);
  return `
  <div class="panel"><div class="panel-body">
    <div class="toolbar">
      <label class="ext-label">统计范围</label>
      <input type="date" id="anaFrom" value="${_ana.from}" style="padding:7px 10px;border:1px solid var(--border);border-radius:8px" onchange="_ana.from=this.value" />
      <span>至</span>
      <input type="date" id="anaTo" value="${_ana.to}" style="padding:7px 10px;border:1px solid var(--border);border-radius:8px" onchange="_ana.to=this.value" />
      <button class="btn sm" onclick="extAnaLoad()">查询</button>
      <button class="btn sm secondary" onclick="anaSetRange(7)">近 7 天</button>
      <button class="btn sm secondary" onclick="anaSetRange(30)">近 30 天</button>
      <button class="btn sm secondary" onclick="anaSetRange(92)">近 92 天</button>
      <button class="btn sm secondary" onclick="anaSetRange(365)">近 12 个月</button>
      <button class="btn sm secondary" onclick="anaThisYear()">今年</button>
      <a class="btn sm secondary" id="anaExport" href="/api/analytics/export?from=${_ana.from}&to=${_ana.to}">导出 CSV</a>
    </div>
    <div class="ext-hint">报告等业务数据长期保留，可随时回查；单次最多统计 3 年，超过 92 天时趋势按月汇总。生成、签发、费用、销售数据按所选范围统计，流程现状与超期清单为全部报告的当前状态。</div>
  </div></div>
  <div id="anaBody" class="ext-hint">加载中…</div>`;
}

function anaThisYear() {
  const y = new Date().getFullYear();
  _ana.from = y + '-01-01'; _ana.to = y + '-12-31';
  extAnaLoad();
}

async function extAnaLoad() {
  const box = document.getElementById('anaBody');
  if (!box) return;
  if (!_ana.from || !_ana.to) return toast('请选择统计范围', 'error');
  const ex = document.getElementById('anaExport');
  if (ex) ex.href = '/api/analytics/export?from=' + _ana.from + '&to=' + _ana.to;
  const d = await API.get('/analytics/overview', { from: _ana.from, to: _ana.to });
  _ana.data = d;
  const k = d.kpis;
  const kpi = (v, label, sub) => `<div class="ext-kpi"><div class="num">${v}</div><div class="lbl">${label}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
  const max = Math.max(1, ...d.trend.map((x) => Math.max(x.created, x.published)));
  const monthCol = d.monthly ? ' style="flex:1 0 34px"' : '';
  const bars = d.trend.map((x) => `<div class="ext-col"${monthCol} title="${x.date}　生成 ${x.created}　签发 ${x.published}">
      <div class="ext-bars"><i class="b1" style="height:${Math.round(x.created / max * 100)}%"></i><i class="b2" style="height:${Math.round(x.published / max * 100)}%"></i></div>
      <div class="ext-col-lbl">${esc(x.date.length === 7 ? x.date.slice(2) : x.date.slice(5))}</div></div>`).join('');
  const typeRows = d.byType.map((x) => `<tr><td>${esc(x.type)}</td><td>${x.count}</td><td>${x.published}</td><td>${x.voided}</td><td>${x.publishRate}%</td><td>${x.onTimeRate}%</td><td>${x.avgCycle}</td><td>${fmtMoney(x.fee)}</td></tr>`).join('') || '<tr><td colspan="8" class="ext-hint">范围内没有生成报告</td></tr>';
  const maxC = Math.max(1, ...d.topCustomers.map((x) => x.count));
  const cust = d.topCustomers.map((x) => `<div class="bar-row"><div class="name" title="${esc(x.customer)}">${esc(x.customer)}</div><div class="bar"><div class="fill" style="width:${Math.round(x.count / maxC * 100)}%"></div></div><div class="val">${x.count}</div></div>`).join('') || '<div class="ext-hint">暂无数据</div>';
  const fn = d.funnel || {};
  const funnel = ['draft', 'pending', 'published', 'void'].map((s) => `<div class="ext-funnel-item">${esc((d.funnelLabels || {})[s] || s)}<b>${fn[s] || 0}</b></div>`).join('');
  const od = d.overdueReports || [];
  const pair = (a, b) => `<div class="ext-kpi"><div class="num">${a}</div><div class="lbl">${b}</div></div>`;
  box.innerHTML = `
  <div class="ext-kpis">
    ${kpi(k.created, '生成报告（份）', '加急 ' + k.expedited + ' 份')}
    ${kpi(k.published, '签发报告（份）')}
    ${kpi(k.voided, '作废报告（份）', '作废率 ' + k.voidRate + '%')}
    ${kpi(k.onTimeRate + '%', '准时签发率', '按期考核 ' + k.dueChecked + ' 份')}
    ${kpi(k.avgCycleDays, '平均计划周期（天）')}
    ${kpi(fmtMoney(k.feeTotal), '报告费用合计（元）', '平均 ' + fmtMoney(k.avgFee) + ' 元/份')}
  </div>
  <div class="ext-2col">
    <div class="panel"><div class="panel-head"><div class="title">生成与签发趋势</div><div class="ext-legend"><i class="b1"></i>生成<i class="b2"></i>签发</div></div><div class="panel-body"><div class="ext-chart">${bars}</div></div></div>
    <div class="panel"><div class="panel-head"><div class="title">报告流程现状（全部）</div></div><div class="panel-body"><div class="ext-funnel">${funnel}</div></div></div>
  </div>
  <div class="panel"><div class="panel-head"><div class="title">按报告类型</div></div><div class="panel-body" style="padding:0"><table><thead><tr><th>报告类型</th><th>生成</th><th>已签发</th><th>已作废</th><th>签发率</th><th>准时率</th><th>平均周期(天)</th><th>费用(元)</th></tr></thead><tbody>${typeRows}</tbody></table></div></div>
  <div class="ext-2col">
    <div class="panel"><div class="panel-head"><div class="title">客户排名（前 10）</div></div><div class="panel-body">${cust}</div></div>
    <div class="panel"><div class="panel-head"><div class="title">销售与回款</div></div><div class="panel-body"><div class="ext-kpis small">
      ${pair(d.sales.quotations, '报价单（份）')}${pair(d.sales.winRate + '%', '报价成交率')}${pair(fmtMoney(d.sales.wonAmount), '成交金额（元）')}
      ${pair(fmtMoney(d.sales.collected), '已回款（元）')}${pair(fmtMoney(d.sales.outstanding), '待收款（元）')}${pair(fmtMoney(d.sales.payable), '待付款（元）')}
    </div></div></div>
  </div>
  <div class="ext-2col">
    <div class="panel"><div class="panel-head"><div class="title">工程与电池护照</div></div><div class="panel-body"><div class="ext-kpis small">
      ${pair(d.engineering.cases, '新立案件（件）')}${pair(d.engineering.casesDone, '完成案件（件）')}${pair(d.engineering.casesOverdue, '超期案件（件）')}
      ${pair(d.engineering.passports, '电池护照（份）')}${pair(d.engineering.passportsActive, '已签发护照')}${pair(d.engineering.passportsRegistered, '已登记欧盟登记册')}
    </div></div></div>
    <div class="panel"><div class="panel-head"><div class="title">超期未交报告</div><button class="btn sm secondary" onclick="go('list/reports')">报告列表</button></div><div class="panel-body" style="padding:0"><table><thead><tr><th>编号</th><th>标题</th><th>应交日期</th><th>情况</th><th></th></tr></thead><tbody>${
      od.map((x) => `<tr><td>${esc(x.no)}</td><td>${esc(x.title)}<div class="ext-muted">${esc(x.customer)}</div></td><td>${esc(x.dueDate)}</td><td><span class="badge red">超期 ${x.daysOverdue} 天</span></td><td><button class="btn sm secondary" onclick="showReport('${x.id}')">查看</button></td></tr>`).join('')
      || '<tr><td colspan="5" class="ext-hint">没有超期未交的报告</td></tr>'}</tbody></table></div></div>
  </div>`;
}

/* ==================== 二维码翻译库 ==================== */
const _tr = { meta: null, lang: 'de' };
function trMap(list, ns) { const m = {}; for (const x of list) if (x.ns === ns) m[x.key] = x.text; return m; }

async function extTranslationsHtml() {
  const meta = await API.get('/translations/meta');
  _tr.meta = meta;
  if (!meta.langs.some((x) => x.code === _tr.lang)) _tr.lang = 'de';
  return `
  <div class="panel"><div class="panel-body">
    <div class="ext-hint" style="margin-bottom:12px">维护二维码公开页在各国语言下的界面文案与字段值译文。扫码时按手机系统语言自动显示；没有维护译文的语言显示英文。界面文案共 ${meta.uiKeys.length} 项。</div>
    <div class="ext-tabs" id="trTabs">${meta.langs.map((l) => trTab(l)).join('')}</div>
  </div></div>
  <div class="panel">
    <div class="panel-head"><div class="title" id="trTitle">译文编辑</div>
      <div class="ops">
        ${meta.sampleToken ? `<a class="btn sm secondary" href="/b/${esc(meta.sampleToken)}?lang=${esc(_tr.lang)}" target="_blank">预览公开页</a>` : ''}
        <a class="btn sm secondary" id="trExport" href="/api/translations/export?lang=${esc(_tr.lang)}">导出</a>
        <label class="btn sm secondary" style="cursor:pointer">导入<input type="file" id="trFile" accept="application/json,.json" style="display:none" onchange="extTrImport(this)" /></label>
        <button class="btn sm danger" onclick="extTrClear()">清空该语言</button>
        <button class="btn sm" onclick="extTrSave()">保存修改</button>
      </div>
    </div>
    <div class="panel-body" id="trBody" style="padding:0">加载中…</div>
  </div>`;
}

function trTab(l) { return `<button class="ext-tab${l.code === _tr.lang ? ' on' : ''}" onclick="extTrLang('${esc(l.code)}')">${esc(l.name)} <span class="ext-muted">${l.pct}%</span></button>`; }

async function extTrLang(code) {
  _tr.lang = code;
  document.querySelectorAll('#trTabs .ext-tab').forEach((b) => b.classList.remove('on'));
  const tabs = document.querySelectorAll('#trTabs .ext-tab');
  const idx = _tr.meta.langs.findIndex((x) => x.code === code);
  if (tabs[idx]) tabs[idx].classList.add('on');
  const ex = document.getElementById('trExport');
  if (ex) ex.href = '/api/translations/export?lang=' + code;
  const pv = document.querySelector('a[href^="/b/"]');
  if (pv) pv.href = pv.href.replace(/lang=[^&]*/, 'lang=' + code);
  await extTrRender();
}

async function extTrRender() {
  const box = document.getElementById('trBody');
  if (!box) return;
  const d = await API.get('/translations', { lang: _tr.lang });
  const ui = trMap(d.list, 'ui'), values = trMap(d.list, 'value');
  const title = document.getElementById('trTitle');
  if (title) {
    const l = d.langs.find((x) => x.code === _tr.lang) || {};
    title.textContent = '译文编辑 · ' + (l.name || _tr.lang) + (l.builtIn ? '（系统自带基础译文，可覆盖）' : '') + `　界面 ${l.uiDone || 0}/${l.uiTotal}　字段值 ${l.valueDone || 0}/${l.valueTotal}`;
  }
  const inp = (ns, key, val, ph) => `<input class="ext-input" data-ns="${ns}" data-key="${esc(key)}" data-orig="${esc(val || '')}" value="${esc(val || '')}" placeholder="${esc(ph || '')}" />`;
  const uiRows = d.uiKeys.map((k) => `<tr><td class="ext-muted">${esc(k.key)}</td><td>${esc(k.label)}</td><td class="ext-muted">${esc(k.en)}</td><td>${inp('ui', k.key, ui[k.key], k.en)}</td></tr>`).join('');
  const sv = d.sourceValues || [];
  const vRows = sv.map((s) => `<tr><td class="ext-muted">${esc(s.from)}</td><td>${esc(s.key)}</td><td class="ext-muted">${esc(s.label)}</td><td>${inp('value', s.key, values[s.key], s.key)}</td></tr>`).join('')
    || '<tr><td colspan="4" class="ext-hint">暂无可翻译的字段值（产品、电芯、电池与公司信息录入后会自动出现在这里）</td></tr>';
  box.innerHTML = `
    <table><thead><tr><th style="width:110px">界面文案</th><th style="width:170px">中文含义</th><th>英文默认</th><th>${esc(_tr.lang)} 译文</th></tr></thead><tbody>${uiRows}</tbody></table>
    <div style="padding:14px 16px 6px;font-weight:600;font-size:14px">字段值（产品名称、型号、分类、状态等业务数据的原文）</div>
    <table><thead><tr><th style="width:110px">来源</th><th>原文</th><th style="width:170px">中文含义</th><th>${esc(_tr.lang)} 译文</th></tr></thead><tbody>${vRows}</tbody></table>
    <div class="ext-hint" style="padding:12px 16px">译文留空表示不翻译（显示原文）。分类与状态类译文建议填写当地语言的名称，例如 Portable battery、In use。</div>`;
}

async function extTrSave() {
  const items = [];
  document.querySelectorAll('#trBody input[data-ns]').forEach((el) => {
    if (el.value.trim() !== el.dataset.orig) items.push({ lang: _tr.lang, ns: el.dataset.ns, key: el.dataset.key, text: el.value.trim() });
  });
  if (!items.length) return toast('没有修改');
  const r = await API.put('/translations', { items });
  toast('已保存 ' + r.saved + ' 条' + (r.removed ? '，删除 ' + r.removed + ' 条' : ''));
  _tr.meta.langs = r.langs;
  document.getElementById('trTabs').innerHTML = r.langs.map((l) => trTab(l)).join('');
  extTrRender();
}

async function extTrClear() {
  if (!confirm('确认清空「' + _tr.lang + '」的全部译文？清空后该语言公开页显示英文。')) return;
  const r = await API.del('/translations?lang=' + _tr.lang);
  toast('已清空 ' + r.removed + ' 条译文');
  _tr.meta.langs = r.langs;
  document.getElementById('trTabs').innerHTML = r.langs.map((l) => trTab(l)).join('');
  extTrRender();
}

function extTrImport(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const j = JSON.parse(reader.result);
      const lang = String(j.lang || '').toLowerCase();
      if (!lang) throw new Error('文件里缺少语言');
      const r = await API.post('/translations/import', { lang, items: j.entries || j.items || [] });
      toast('已导入 ' + r.imported + ' 条译文' + (r.skipped ? '，跳过 ' + r.skipped + ' 条' : ''));
      _tr.lang = lang;
      _tr.meta.langs = r.langs;
      document.getElementById('trTabs').innerHTML = r.langs.map((l) => trTab(l)).join('');
      extTrRender();
    } catch (e) { toast('导入失败：' + e.message, 'error'); }
    input.value = '';
  };
  reader.readAsText(file, 'utf-8');
}

/* ==================== AI / OCR 报告助手 ==================== */
const _ai = { types: [], result: null, img: null };
const AI_SRC = { ai: ['AI 识别', 'blue'], rule: ['规则识别', 'gray'], both: ['AI + 规则', 'green'] };

async function extAiHtml() {
  let st = { configured: false, hasVision: false };
  try { st = await API.get('/ai/settings'); } catch (e) { /* 平台超管等无公司账号 */ }
  _ai.types = lookupCache.reportTypes.filter((x) => x.status !== 'inactive');
  const typeOpts = _ai.types.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
  const usage = st.usage || {};
  return `
  <div class="panel"><div class="panel-head"><div class="title">AI 报告助手</div>
    ${hasPerm('setting') ? '<button class="btn sm secondary" onclick="extAiSettings()">AI 设置</button>' : ''}
  </div><div class="panel-body">
    <div class="reg-box ${st.configured ? 'ok' : 'info'}" id="aiState">${
      st.configured
        ? '已接入模型「' + esc(st.model) + '」' + (st.hasVision ? '，支持图片识别（' + esc(st.visionModel) + '）' : '，未配置视觉模型，暂不支持图片识别') + '。本月已调用 ' + (usage.calls || 0) + ' 次。'
        : '尚未配置 AI 模型：当前使用<b>本地规则识别</b>，按字段名称在文字中查找取值，内容不会上传；配置模型后可识别图片并起草、润色检测结论。'}</div>
    <div class="form-grid">
      <div class="form-item"><label>报告类型</label><select id="aiType" onchange="extAiApplyType()">${typeOpts}</select></div>
      <div class="form-item"><label>识别方式</label>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn secondary" id="aiTxtBtn" onclick="extAiExtract()"${_ai.types.length ? '' : ' disabled'}>识别文字</button>
          <label class="btn secondary" style="cursor:pointer${st.hasVision ? '' : ';opacity:.55'}">上传图片识别<input type="file" accept="image/*" style="display:none" onchange="extAiPickImage(this)"${st.hasVision ? '' : ' disabled'} /></label>
        </div>
        <div class="hint">${st.hasVision ? '支持检测报告、委托单、测试记录的照片或扫描件' : '图片识别需先在「AI 设置」中配置视觉模型'}</div>
      </div>
      <div class="form-item full"><label>粘贴报告或委托单文字（每行一项，如「委托单位：××公司」）</label>
        <textarea id="aiText" rows="8" placeholder="例如：&#10;委托单位：深圳某某新能源有限公司&#10;样品名称：锂离子电池&#10;型号：INR18650-25R&#10;标称容量：2500mAh&#10;检测结论：所检项目符合 GB 31241 要求"></textarea></div>
    </div>
  </div></div>
  <div id="aiResult"></div>`;
}

function extAiApplyType() {
  if (_ai.result) extAiResult(_ai.result);
}

async function extAiExtract() {
  const text = document.getElementById('aiText').value;
  if (!text.trim()) return toast('请先粘贴要识别的文字', 'error');
  const btn = document.getElementById('aiTxtBtn');
  btn.disabled = true; btn.textContent = '识别中…';
  try {
    _ai.result = await API.post('/ai/extract', { text, typeId: document.getElementById('aiType').value });
    extAiResult(_ai.result);
  } catch (e) { toast(e.message, 'error'); }
  finally { btn.disabled = false; btn.textContent = '识别文字'; }
}

function extAiPickImage(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = async () => {
      // 长边压到 2000 像素以内，控制上传体积
      const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      _ai.img = cv.toDataURL('image/jpeg', 0.86);
      await extAiOcr();
    };
    img.onerror = () => toast('图片读取失败', 'error');
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

async function extAiOcr() {
  if (!_ai.img) return;
  const box = document.getElementById('aiResult');
  box.innerHTML = '<div class="ext-hint">正在识别图片文字，请稍候…</div>';
  try {
    _ai.result = await API.post('/ai/ocr', { image: _ai.img, typeId: document.getElementById('aiType').value });
    document.getElementById('aiText').value = _ai.result.ocrText || '';
    extAiResult(_ai.result);
  } catch (e) { box.innerHTML = ''; toast(e.message, 'error'); }
  finally { _ai.img = null; }
}

function extAiResult(r) {
  const box = document.getElementById('aiResult');
  if (!box) return;
  const type = _ai.types.find((x) => x.id === document.getElementById('aiType').value) || {};
  const cur = _ai.result || r;
  const fields = type.fields || [];
  const rows = fields.map((f) => {
    const v = cur.fields[f.key] || '';
    const s = AI_SRC[cur.sources[f.key]] || ['', ''];
    const input = f.type === 'textarea'
      ? `<textarea class="ext-input" rows="2" data-f="${esc(f.key)}">${esc(v)}</textarea>`
      : `<input class="ext-input" type="${f.type === 'date' ? 'date' : 'text'}" data-f="${esc(f.key)}" value="${esc(v)}" />`;
    return `<tr><td>${esc(f.label)}${f.required ? ' <span style="color:var(--danger)">*</span>' : ''}</td><td>${input}</td><td>${s[0] ? `<span class="badge ${s[1]}">${s[0]}</span>` : '<span class="ext-muted">未识别</span>'}</td></tr>`;
  }).join('');
  const miss = (cur.missing || []).map((x) => `<span class="badge orange">${esc(x)}</span>`).join(' ');
  const custOpts = '<option value="">请选择</option>' + lookupCache.customers.map((c) => `<option value="${c.id}"${cur.customerId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
  box.innerHTML = `
  <div class="panel"><div class="panel-head"><div class="title">识别结果${r.ocrText ? '（图片文字识别）' : ''}</div>
    <div class="ops">
      <button class="btn sm secondary" onclick="extAiConclusion()">起草检测结论</button>
      <button class="btn sm secondary" onclick="extAiPolish()">润色结论</button>
      <button class="btn sm" onclick="extAiToReport()">填入报告生成表单</button>
    </div></div>
  <div class="panel-body">
    ${r.notice ? `<div class="reg-box ${r.mode === 'rules' ? 'info' : 'warn'}" style="margin:0 0 12px">${esc(r.notice)}</div>` : ''}
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px">
      <span>识别方式：<span class="badge ${r.mode === 'ai' ? 'green' : 'blue'}">${r.mode === 'ai' ? 'AI 模型' : '本地规则'}</span></span>
      <span>客户</span><select id="aiCustomer" style="padding:6px 10px;border:1px solid var(--border);border-radius:8px">${custOpts}</select>
      <span>必填项未识别：${miss || '<span class="badge green">无</span>'}</span>
    </div>
    <table><thead><tr><th style="width:190px">字段</th><th>取值（可修改）</th><th style="width:110px">来源</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="ext-hint">识别结果仅供参考，请逐项核对后再生成报告。规则识别不会判断内容是否合规。</div>
  </div></div>`;
}

function extAiCollect() {
  const fields = {};
  document.querySelectorAll('#aiResult [data-f]').forEach((el) => { fields[el.dataset.f] = el.value.trim(); });
  return { fields, customerId: (document.getElementById('aiCustomer') || {}).value || '' };
}

async function extAiConclusion() {
  const { fields } = extAiCollect();
  const r = await API.post('/ai/conclusion', { typeId: document.getElementById('aiType').value, fields });
  const el = document.querySelector('#aiResult [data-f="conclusion"]');
  if (el) { el.value = r.text; toast('已生成结论草稿，请工程师审核'); }
  else showModal('检测结论草稿（请工程师审核）', `<div class="ext-hint" style="margin-bottom:10px">该报告类型没有「检测结论」字段，草稿如下：</div><pre class="ext-pre">${esc(r.text)}</pre>`);
}

async function extAiPolish() {
  const { fields } = extAiCollect();
  if (!fields.conclusion) return toast('请先识别或填写检测结论', 'error');
  const r = await API.post('/ai/polish', { text: fields.conclusion });
  const el = document.querySelector('#aiResult [data-f="conclusion"]');
  if (el) { el.value = r.text; toast('结论已润色，请核对'); }
}

function extAiToReport() {
  const { fields, customerId } = extAiCollect();
  const type = _ai.types.find((x) => x.id === document.getElementById('aiType').value);
  if (!type) return;
  window._aiPrefill = { typeId: type.id, title: type.name, customerId, data: fields };
  go('report/generate');
}

async function extAiSettings() {
  let st = { baseUrl: '', model: '', visionModel: '', hasKey: false };
  try { st = await API.get('/ai/settings'); } catch (e) { /* ignore */ }
  showModal('AI 设置',
    `<div class="ext-hint" style="margin-bottom:12px">填写兼容 OpenAI 接口格式的模型服务（如火山方舟、通义千问、DeepSeek、OpenAI）。API Key 只保存在本系统数据库中，不会返回给浏览器。修改时密钥留空表示保持不变。</div>
    <div class="form-grid">
      ${mkInput('ai_baseUrl', '接口地址（Base URL）', st.baseUrl, 'placeholder="https://xxx/v1"')}
      ${mkInput('ai_model', '文本模型名称', st.model, 'placeholder="如：doubao-seed-1-6-250615"')}
      ${mkInput('ai_apiKey', 'API Key' + (st.hasKey ? '（已设置，留空不改）' : ''), '', 'type="password" autocomplete="new-password"')}
      ${mkInput('ai_visionModel', '视觉模型名称（图片识别用，可留空）', st.visionModel, 'placeholder="如：doubao-seed-1-6-vision-250815"')}
    </div>
    <div id="aiTestMsg"></div>
    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px">
      <button class="btn secondary" onclick="closeModal()">取消</button>
      <button class="btn secondary" id="aiTestBtn" onclick="extAiTest()">测试连接</button>
      <button class="btn" onclick="extAiSaveSettings()">保存</button>
    </div>`);
}

async function extAiSaveSettings() {
  const v = (k) => { const el = document.getElementById(k); return el ? el.value.trim() : ''; };
  await API.put('/ai/settings', { baseUrl: v('ai_baseUrl'), model: v('ai_model'), visionModel: v('ai_visionModel'), apiKey: v('ai_apiKey') });
  closeModal();
  toast('AI 设置已保存');
  reload();
}

async function extAiTest() {
  const v = (k) => { const el = document.getElementById(k); return el ? el.value.trim() : ''; };
  const msg = document.getElementById('aiTestMsg');
  const btn = document.getElementById('aiTestBtn');
  btn.disabled = true; msg.innerHTML = '<div class="ext-hint">正在连接模型…</div>';
  try {
    // 先保存再测试，保证测试的是当前填写的内容
    await API.put('/ai/settings', { baseUrl: v('ai_baseUrl'), model: v('ai_model'), visionModel: v('ai_visionModel'), apiKey: v('ai_apiKey') });
    const r = await API.post('/ai/test');
    msg.innerHTML = `<div class="reg-box ${r.ok ? 'ok' : 'bad'}">${esc(r.message)}</div>`;
  } catch (e) { msg.innerHTML = `<div class="reg-box bad">${esc(e.message)}</div>`; }
  finally { btn.disabled = false; }
}

/* ==================== 报告签发通知：通知设置 / 通知记录 / 通知客户 ==================== */
const NT_NAME = { email: '邮件', sms: '短信', wechat: '微信', qq: 'QQ', api: '第三方接口' };
const NT_TARGET_PH = { email: '收件邮箱', sms: '手机号', wechat: '微信 OpenID（公众号模板消息）', qq: 'QQ 号', api: '无需填写，直接测试' };
const _nt = { s: null };

function ntField(label, inner, full) { return `<div class="form-item${full ? ' full' : ''}"><label>${label}</label>${inner}</div>`; }
function ntInput(code, field, label, val, opt) {
  opt = opt || {};
  return ntField(label, `<input id="nt_${code}_${field}" type="${opt.type || 'text'}" value="${esc(val == null ? '' : val)}" placeholder="${esc(opt.ph || '')}" ${opt.attrs || ''} />`, opt.full);
}
function ntSelect(code, field, label, val, opts) {
  return ntField(label, `<select id="nt_${code}_${field}">${opts.map((o) => `<option value="${esc(o[0])}"${String(val) === o[0] ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`);
}
function ntArea(code, field, label, val, ph) {
  return ntField(label, `<textarea id="nt_${code}_${field}" rows="3" placeholder="${esc(ph || '')}">${esc(val == null ? '' : val)}</textarea>`, true);
}
function ntCard(code, body, extra) {
  const s = _nt.s, c = s.channels[code], r = s.ready[code];
  return `<div class="panel"><div class="panel-head"><div class="title">${NT_NAME[code]}通知</div>
      <div class="ops">${r.ready ? '<span class="badge green">已配置</span>' : '<span class="badge gray">未配置</span>'}
      <label class="ext-check"><input type="checkbox" id="nt_${code}_enabled" ${c.enabled ? 'checked' : ''} onchange="document.getElementById('nt_${code}_test').disabled=!this.checked" />签发后自动发送</label></div></div>
    <div class="panel-body">${body}
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px">
        <span class="ext-label">发送测试</span>
        <input id="nt_${code}_target" class="search" placeholder="${esc(NT_TARGET_PH[code])}" />
        <button class="btn sm secondary" id="nt_${code}_test" ${c.enabled ? '' : 'disabled'} onclick="extNtTest('${code}')">发送测试</button>
        <span class="ext-muted">${extra || ''}</span>
      </div>
    </div></div>`;
}
const ntVal = (code, f) => { const el = document.getElementById('nt_' + code + '_' + f); return el ? (el.type === 'checkbox' ? el.checked : el.value.trim()) : ''; };

async function extNotifySettingsHtml() {
  const s = await API.get('/notify/settings');
  _nt.s = s;
  const c = s.channels;
  return `
  <div class="panel"><div class="panel-body" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
    <label class="ext-check" style="font-size:14px"><input type="checkbox" id="nt_auto" ${s.auto ? 'checked' : ''} />报告签发后自动通知客户</label>
    <span class="ext-muted">关闭后仍可在报告列表中手动点「通知客户」。客户的邮箱、手机号、QQ 号、微信 OpenID 在「客户管理」中维护。</span>
    <button class="btn sm" style="margin-left:auto" onclick="extNtSave()">保存设置</button>
  </div></div>
  ${ntCard('email', `<div class="form-grid">
      ${ntInput('email', 'host', 'SMTP 服务器', c.email.host, { ph: '如 smtp.exmail.qq.com' })}${ntInput('email', 'port', '端口', c.email.port || '465', { type: 'number' })}
      ${ntSelect('email', 'secure', '加密方式', c.email.secure === false ? 'plain' : 'ssl', [['ssl', 'SSL / TLS（465）'], ['plain', 'STARTTLS（587 等）']])}
      ${ntInput('email', 'user', '发件账号', c.email.user, { ph: '如 service@example.com' })}
      ${ntInput('email', 'pass', '密码 / 授权码' + (c.email.hasPass ? '（已设置，留空不改）' : ''), '', { type: 'password', ph: c.email.hasPass ? '••••••' : '' })}
      ${ntInput('email', 'fromName', '发件人显示名称', c.email.fromName, { ph: '留空使用公司名称' })}
    </div>`, '企业邮箱、QQ 邮箱、163 等均支持，密码处一般填「授权码」')}
  ${ntCard('sms', `<div class="form-grid">
      ${ntSelect('sms', 'provider', '短信服务商', c.sms.provider || 'aliyun', [['aliyun', '阿里云短信'], ['webhook', '短信转发接口（其他服务商）']])}
      ${ntInput('sms', 'signName', '短信签名', c.sms.signName, { ph: '如 东莞极准检测' })}
      ${ntInput('sms', 'accessKeyId', 'AccessKey ID' + (c.sms.hasAccessKeyId ? '（已设置，留空不改）' : ''), '', { type: 'password' })}
      ${ntInput('sms', 'accessKeySecret', 'AccessKey Secret' + (c.sms.hasAccessKeySecret ? '（已设置，留空不改）' : ''), '', { type: 'password' })}
      ${ntInput('sms', 'templateCode', '模板编号', c.sms.templateCode, { ph: '如 SMS_123456789' })}
      ${ntArea('sms', 'templateVars', '模板变量（JSON，可用 ${no} ${title} ${customer} ${company} ${date} ${verifyUrl}）', c.sms.templateVars || '{"no":"${no}"}', '{"no":"${no}"}')}
      ${ntArea('sms', 'webhook', '短信转发接口地址' + (c.sms.hasWebhook ? '（已设置，留空不改）' : ''), c.sms.webhook || '', '仅「短信转发接口」方式使用；系统会 POST {phone, params, content}')}
    </div>`, '阿里云短信需要在控制台先申请签名与模板')}
  ${ntCard('wechat', `<div class="form-grid">
      ${ntSelect('wechat', 'provider', '微信通知方式', c.wechat.provider || 'wecom', [['wecom', '企业微信群机器人'], ['mp', '公众号模板消息'], ['webhook', '微信转发接口']])}
      ${ntArea('wechat', 'webhook', '群机器人 / 转发接口 Webhook' + (c.wechat.hasWebhook ? '（已设置，留空不改）' : ''), c.wechat.webhook || '', 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=…')}
      ${ntInput('wechat', 'appid', '公众号 AppID', c.wechat.appid)}
      ${ntInput('wechat', 'secret', '公众号 AppSecret' + (c.wechat.hasSecret ? '（已设置，留空不改）' : ''), '', { type: 'password' })}
      ${ntInput('wechat', 'templateId', '模板编号', c.wechat.templateId)}
      ${ntArea('wechat', 'templateData', '模板字段（JSON）', c.wechat.templateData || '{"character_string1":{"value":"${no}"}}', '{"character_string1":{"value":"${no}"}}')}
    </div>`, '群机器人发到内部群；公众号模板消息发给客户的微信，需要客户的 OpenID')}
  ${ntCard('qq', `<div class="form-grid">
      ${ntSelect('qq', 'provider', 'QQ 通知方式', c.qq.provider || 'qmsg', [['qmsg', 'Qmsg 酱（发到客户 QQ）'], ['webhook', 'QQ 转发接口']])}
      ${ntInput('qq', 'key', 'Qmsg KEY' + (c.qq.hasKey ? '（已设置，留空不改）' : ''), '', { type: 'password' })}
      ${ntArea('qq', 'webhook', 'QQ 转发接口地址' + (c.qq.hasWebhook ? '（已设置，留空不改）' : ''), c.qq.webhook || '', '系统会 POST {qq, reportNo, content, url}')}
    </div>`, '个人 QQ 没有官方发送接口，Qmsg 酱为第三方服务（qmsg.zendee.cn）')}
  ${ntCard('api', `<div class="form-grid">
      ${ntArea('api', 'url', '接口地址', c.api.url, 'https://…（系统会 POST 报告与客户信息的 JSON）')}
      ${ntInput('api', 'token', '接口令牌' + (c.api.hasToken ? '（已设置，留空不改）' : ''), '', { type: 'password', ph: '放入 Authorization 与 X-Token 请求头' })}
    </div>`, '用于对接自建系统、企微/钉钉中转、其他通知服务商')}`;
}

async function extNtSave() {
  const auto = document.getElementById('nt_auto');
  const body = { auto: !!(auto && auto.checked), email: {}, sms: {}, wechat: {}, qq: {}, api: {} };
  const put = (code, f) => { body[code][f] = ntVal(code, f); };
  put('email', 'enabled'); put('email', 'host'); put('email', 'port'); put('email', 'secure'); put('email', 'user'); put('email', 'pass'); put('email', 'fromName');
  body.email.secure = ntVal('email', 'secure') !== 'plain';
  for (const f of ['enabled', 'provider', 'signName', 'accessKeyId', 'accessKeySecret', 'templateCode', 'templateVars', 'webhook']) put('sms', f);
  for (const f of ['enabled', 'provider', 'webhook', 'appid', 'secret', 'templateId', 'templateData']) put('wechat', f);
  for (const f of ['enabled', 'provider', 'key', 'webhook']) put('qq', f);
  for (const f of ['enabled', 'url', 'token']) put('api', f);
  await API.put('/notify/settings', body);
  toast('通知设置已保存');
  reload();
}

async function extNtTest(code) {
  const target = ntVal(code, 'target');
  if (code !== 'api' && !target) return toast('请先填写测试的' + NT_TARGET_PH[code], 'error');
  const btn = document.getElementById('nt_' + code + '_test');
  btn.disabled = true;
  try { const r = await API.post('/notify/test', { channel: code, target }); toast(r.message || '发送成功'); }
  catch (e) { toast('测试失败：' + e.message, 'error'); }
  finally { btn.disabled = false; }
}

async function extNotifyLogsHtml() {
  return `
  <div class="panel"><div class="panel-head"><div class="title">通知记录</div>
      <div class="ops">
        <select id="nlChannel" onchange="extNlRender()"><option value="">全部渠道</option>${Object.keys(NT_NAME).map((k) => `<option value="${k}">${NT_NAME[k]}</option>`).join('')}</select>
        <select id="nlStatus" onchange="extNlRender()"><option value="">全部状态</option><option value="sent">已发送</option><option value="failed">失败</option><option value="skipped">未发送</option></select>
        <button class="btn sm secondary" onclick="extNlRender()">刷新</button>
      </div></div>
    <div class="panel-body" style="padding:0"><table><thead><tr><th>时间</th><th>报告编号</th><th>渠道</th><th>发送到</th><th>状态</th><th>说明</th><th>方式</th><th>操作</th></tr></thead><tbody id="nlRows"><tr><td colspan="8" class="ext-hint">加载中…</td></tr></tbody></table></div></div>`;
}

async function extNlRender() {
  const d = await API.get('/notify/logs', { channel: ntVal('nl', 'Channel'), status: ntVal('nl', 'Status'), pageSize: 100 });
  const rows = d.list || [];
  const labels = d.statusLabels || {};
  document.getElementById('nlRows').innerHTML = rows.map((x) => `<tr>
    <td style="white-space:nowrap">${fmtDate(x.at)}</td>
    <td>${esc(x.reportNo || '-')}</td>
    <td>${esc(NT_NAME[x.channel] || x.channel)}</td>
    <td>${esc(x.target || '-')}</td>
    <td><span class="badge ${(labels[x.status] || ['', 'gray'])[1]}">${esc((labels[x.status] || [x.status])[0])}</span></td>
    <td style="max-width:360px">${esc(x.error || x.detail || '')}</td>
    <td>${x.trigger === 'auto' ? '自动' : (x.trigger === 'resend' ? '重发' : '手动')}${x.by ? ' · ' + esc(x.by) : ''}</td>
    <td>${x.status !== 'sent' ? `<button class="btn sm secondary" onclick="extNlResend('${x.id}')">重发</button>` : ''}</td>
  </tr>`).join('') || '<tr><td colspan="8" class="ext-hint">暂无通知记录</td></tr>';
}
async function extNlResend(id) {
  const r = await API.post('/notify/resend', { id });
  toast(r.ok ? '已重新发送' : '发送未成功：' + (r.error || ''), r.ok ? '' : 'error');
  extNlRender();
}

// 报告列表「通知客户」：选择渠道后发送，并显示该报告的通知记录
async function notifyReport(id) {
  const d = await API.get('/notify/status', { reportId: id });
  const c = d.customer;
  if (!c) return toast('该报告没有关联客户，请先编辑报告的客户', 'error');
  const need = { email: '邮箱', sms: '手机号', qq: 'QQ 号', wechat: 'OpenID' };
  const boxes = d.channels.map((x) => {
    const target = d.targets[x.code];
    const noTarget = x.needTarget && !target;
    const dis = !!x.missing || noTarget;
    return `<label class="ext-check" style="align-items:flex-start" title="${esc(x.missing || '')}">
      <input type="checkbox" value="${x.code}" ${dis ? 'disabled' : 'checked'} />
      <span>${esc(x.name)}${x.missing ? ' <span class="ext-muted">未配置</span>' : ''}${noTarget ? ' <span class="ext-muted">客户未填' + need[x.code] + '</span>' : (target ? ' <span class="ext-muted">' + esc(target) + '</span>' : '')}</span></label>`;
  }).join('');
  const logs = (d.list || []).slice(0, 6).map((x) => `<div style="font-size:12px;color:#6b7280">${fmtDate(x.at)} · ${esc(NT_NAME[x.channel] || x.channel)} · ${esc((d.statusLabels[x.status] || [x.status])[0])}${x.error ? ' · ' + esc(x.error) : ''}</div>`).join('');
  showModal('通知客户 · 报告 ' + d.report.no,
    `<div class="kv" style="margin-bottom:14px">
      <div class="k">客户</div><div class="v">${esc(c.name)}</div>
      <div class="k">邮箱 / 手机</div><div class="v">${esc(c.email || '-')} / ${esc(c.phone || '-')}</div>
      <div class="k">QQ / 微信</div><div class="v">${esc(c.qq || '-')} / ${esc(c.wechatOpenId || '-')}</div>
      <div class="k">验证链接</div><div class="v" style="word-break:break-all">${esc(location.origin || '')}/r/ + 报告二维码编号</div>
    </div>
    <div class="ext-label" style="margin-bottom:8px">选择发送渠道</div>
    <div id="nlSendBox" style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px">${boxes}</div>
    <div style="display:flex;justify-content:flex-end;gap:10px"><button class="btn secondary" onclick="closeModal()">关闭</button><button class="btn" onclick="notifyReportSend('${id}')">发送通知</button></div>
    ${logs ? '<div style="margin-top:16px"><div class="ext-label" style="margin-bottom:6px">最近的发送记录</div>' + logs + '</div>' : ''}`);
}

async function notifyReportSend(id) {
  const channels = Array.from(document.querySelectorAll('#nlSendBox input:checked')).map((x) => x.value);
  if (!channels.length) return toast('请至少选择一个渠道', 'error');
  const r = await API.post('/notify/send', { reportId: id, channels });
  closeModal();
  toast('已发送 ' + r.sent + ' 个渠道' + (r.skipped ? '，' + r.skipped + ' 个未发送（' + r.results.filter((x) => x.skipped).map((x) => x.error).join('；') + '）' : '') + (r.failed ? '，' + r.failed + ' 个失败，可在「通知记录」中查看并重发' : ''), r.failed ? 'error' : '');
}
