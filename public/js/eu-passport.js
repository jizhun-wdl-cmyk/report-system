'use strict';
/* ============ 欧盟电池二维码护照（ESPR 2024/1781 附件XIII）============ */
let EU_SCHEMA = null;
async function euSchema() {
  if (!EU_SCHEMA) EU_SCHEMA = await API.get('/eu-passports/schema');
  return EU_SCHEMA;
}
const INDUSTRY_LABEL = { battery: '电池', electronics: '电子产品', textile: '纺织品', tyre: '轮胎', furniture: '家具', construction: '建筑', chemical: '化学品', toy: '玩具' };
const EU_STATUS = { draft: ['草稿', 'gray'], active: ['活跃', 'green'], archived: ['已归档', 'red'] };
function euBadge(v) { const s = EU_STATUS[v] || [v, 'gray']; return `<span class="badge ${s[1]}">${s[0]}</span>`; }
const EU_REG = { none: ['未登记', 'gray'], processing: ['登记处理中', 'blue'], registered: ['已登记', 'green'], failed: ['登记未通过', 'red'], error: ['登记异常', 'red'] };
function euRegBadge(s) { const x = EU_REG[s] || EU_REG.none; return `<span class="badge ${x[1]}">${x[0]}</span>`; }
// 护页顶部显示所选电池类别的中文名称
function euCategoryLabel(data) {
  const f = (EU_SCHEMA && EU_SCHEMA.sections || []).flatMap((s) => s.fields).find((x) => x.k === 'batteryCategory');
  const hit = f && (f.options || []).find((o) => o[0] === ((data || {}).batteryCategory || ''));
  return hit ? hit[1].replace(/（.*$/, '') : '未选择类别';
}
let EU_JUMP_SEC = '';

async function euListHtml() {
  let list = [];
  try { list = (await API.get('/eu-passports', { pageSize: 200 })).list || []; } catch (e) { return `<div class="empty">${esc(e.message)}</div>`; }
  const total = list.length, active = list.filter((x) => x.status === 'active').length;
  const registered = list.filter((x) => x.registryState === 'registered').length;
  const req = list.reduce((s, x) => s + ((x.completion && x.completion.required) || 0), 0);
  const filled = list.reduce((s, x) => s + ((x.completion && x.completion.filled) || 0), 0);
  const scans = list.reduce((s, x) => s + ((x.scans && x.scans.length) || 0), 0);
  const pct = req ? Math.round((filled / req) * 100) : 0;
  const rows = list.length ? list.map((r) => {
    const c = r.completion || { filled: 0, required: 0 };
    const p = c.required ? Math.round((c.filled / c.required) * 100) : 0;
    return `<tr>
      <td><input type="checkbox" class="eu-chk" value="${r.id}" /></td>
      <td>${esc(r.gtin || '-')}</td>
      <td><a href="javascript:;" onclick="go('eu/edit/${r.id}')">${esc(r.productName)}</a><div style="font-size:11px;color:#9ca3af">${esc(r.no)} · ${r.customerName ? esc(r.customerName) : '<span style="color:#f59e0b">未关联客户</span>'}</div></td>
      <td>${esc(INDUSTRY_LABEL[r.industry] || r.industry || '-')}</td>
      <td><span class="badge ${p === 100 ? 'green' : 'orange'}">${c.filled} / ${c.required} 必填</span>
        <div class="bar" style="margin-top:4px;width:90px"><div class="fill" style="width:${p}%"></div></div></td>
      <td>${euBadge(r.status)}</td>
      <td>${(r.scans && r.scans.length) || 0}</td>
      <td><a href="javascript:;" onclick="euReg('${r.id}')" title="欧盟登记">${euRegBadge(r.registryState)}</a></td>
      <td class="ops">
        <button class="btn sm secondary" onclick="euReg('${r.id}')" title="欧盟登记">🇪🇺</button>
        <a class="btn sm secondary" href="/p/eu/${r.qrToken}" target="_blank" title="护照页">👁</a>
        <button class="btn sm secondary" onclick="euQr('${r.id}')" title="二维码">▣</button>
        <a class="btn sm secondary" href="/api/eu-passports/${r.id}/doc?lang=zh" target="_blank" title="DoC">📑</a>
        <a class="btn sm secondary" href="/api/eu-passports/${r.id}/doc?lang=en" target="_blank" title="DoC (EN)">📄</a>
        <button class="btn sm secondary" onclick="go('eu/edit/${r.id}')" title="编辑">✎</button>
        <button class="btn sm danger" onclick="euDel('${r.id}')" title="删除">🗑</button>
      </td></tr>`;
  }).join('') : `<tr><td colspan="9" class="empty">暂无护照，点击「添加产品」开始创建</td></tr>`;
  return `
  <div class="cards">
    <div class="stat-card"><div class="num">${total}</div><div class="lbl">产品总数</div></div>
    <div class="stat-card"><div class="num">${active}</div><div class="lbl">活跃护照</div></div>
    <div class="stat-card"><div class="num">${pct}%</div><div class="lbl">必填项完成率</div></div>
    <div class="stat-card"><div class="num">${registered}</div><div class="lbl">已登记欧盟登记册</div></div>
    <div class="stat-card"><div class="num">${scans}</div><div class="lbl">扫码确认次数</div></div>
  </div>
  <div class="panel">
    <div class="panel-head">
      <div class="title">欧盟电池二维码护照 <small style="font-weight:normal;color:#9ca3af;margin-left:8px">ESPR (EU) 2024/1781 第13条 · 附件XIII · 电池条例 (EU) 2023/1542</small></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" onclick="go('eu/new')">＋ 添加产品</button>
        <button class="btn" style="background:#1d4ed8" onclick="euRegSubmit()">提交欧盟登记</button>
        <button class="btn secondary" onclick="euRegConfig()">登记设置</button>
        <button class="btn secondary" onclick="euBatchQr()">下载二维码</button>
        <select id="euDocLang" style="padding:6px;border:1px solid #d1d5db;border-radius:6px">${['en', 'de', 'fr', 'es', 'it', 'nl', 'pl', 'zh'].map((l) => `<option value="${l}">${l.toUpperCase()}</option>`).join('')}</select>
        <a class="btn secondary" href="javascript:;" onclick="euDocs(false)">下载符合性声明</a>
        <button class="btn secondary" onclick="euDocs(true)">批量签发 DoC</button>
        <a class="btn secondary" href="/api/eu-passports/export" title="导出护照数据包（JSON）">导出数据包</a>
      </div>
    </div>
    <div class="panel-body">
      <table><thead><tr><th></th><th>产品标识</th><th>产品</th><th>行业</th><th>合规</th><th>状态</th><th>扫码</th><th>欧盟登记</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table>
      <div style="margin-top:12px;color:#9ca3af;font-size:12px;line-height:1.7">「提交欧盟登记」：签发护照并补齐登记册要求的数据后，由系统提交到欧盟 DPP 登记册。每份护照用其所属客户（电池厂商）的服务账号提交，护照登记在该客户名下；服务账号在「登记设置」中按客户分别配置。未关联客户或客户尚未配置服务账号的护照会被跳过。登记册会读取每份护照地址上的官方格式数据并校验，处理结果在护照的「欧盟登记」中查看。勾选护照只提交所选，不勾选则提交全部已签发护照。</div>
    </div>
  </div>`;
}

function euSelected() { return [...document.querySelectorAll('.eu-chk:checked')].map((x) => x.value); }
async function euBatchQr() {
  const ids = euSelected();
  const list = (await API.get('/eu-passports', { pageSize: 200 })).list || [];
  const targets = list.filter((x) => !ids.length || ids.includes(x.id));
  if (!targets.length) return toast('没有可下载的护照', 'error');
  const html = `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px">` + targets.map((r) => `
    <div style="text-align:center;border:1px solid #e5e7eb;border-radius:10px;padding:12px">
      <img src="/api/qr?text=${encodeURIComponent(r.qrUrl)}&size=300" style="width:200px;height:200px" />
      <div style="font-weight:600;margin-top:6px">${esc(r.productName)}</div>
      <div style="font-size:12px;color:#6b7280">GTIN ${esc(r.gtin || '-')} · ${esc(r.no)}</div>
      <a class="btn sm secondary" style="margin-top:6px" download="EU-DPP-${esc(r.gtin || r.id)}.png" href="/api/qr?text=${encodeURIComponent(r.qrUrl)}&size=800">下载二维码 PNG</a>
    </div>`).join('') + '</div>';
  showModal('护照二维码（扫码打开 26 语言护照页）', html);
}
function euDocs(all) {
  const lang = document.getElementById('euDocLang').value;
  const ids = euSelected();
  if (all) { openInNewTab('/api/eu-passports/docs?lang=' + lang); toast('已生成全部活跃护照的 DoC'); return; }
  if (!ids.length) return euBatchQr();
  ids.forEach((id) => openInNewTab('/api/eu-passports/' + id + '/doc?lang=' + lang));
}
function openInNewTab(u) { window.open(u, '_blank'); }
let _modal = null;
function showModal(title, body) {
  if (_modal) _modal.remove();
  _modal = document.createElement('div');
  _modal.className = 'modal-mask';
  _modal.innerHTML = `<div class="modal"><div class="modal-head"><div class="t">${esc(title)}</div><button class="btn sm secondary" onclick="closeModal()">关闭</button></div><div class="modal-body">${body}</div></div>`;
  document.body.appendChild(_modal);
}
function closeModal() { if (_modal) { _modal.remove(); _modal = null; } }
async function euQr(id) {
  const r = await API.get('/eu-passports/' + id);
  showModal('护照二维码', `<div style="text-align:center">
    <img src="/api/qr?text=${encodeURIComponent(r.qrUrl)}&size=360" style="width:280px;height:280px" />
    <div style="margin-top:8px;font-weight:600">${esc(r.productName)}</div>
    <div style="font-size:12px;color:#6b7280;word-break:break-all">${esc(r.qrUrl)}</div>
    <div style="margin-top:10px;display:flex;gap:8px;justify-content:center">
      <a class="btn sm secondary" download="EU-DPP-${esc(r.gtin || r.id)}.png" href="/api/qr?text=${encodeURIComponent(r.qrUrl)}&size=800">下载 PNG</a>
      <a class="btn sm secondary" href="/p/eu/${r.qrToken}" target="_blank">打开护照页</a>
    </div></div>`);
}
async function euDel(id) {
  if (!confirm('确认删除该护照？二维码将失效。')) return;
  try { await API.del('/eu-passports/' + id); toast('已删除'); reload(); } catch (e) { toast(e.message, 'error'); }
}

/* ---------- 编辑器 ---------- */
let EU_REC = null, EU_SEC = 'ident';
async function euEditHtml(id) {
  const schema = await euSchema();
  EU_REC = id ? await API.get('/eu-passports/' + id) : { productName: '', gtin: '', serial: '', batteryId: '', data: {}, status: 'draft', completion: { filled: 0, required: schema.requiredTotal, per: {} } };
  // 从「欧盟登记」清单跳转过来时，直接定位到需要补填的板块
  EU_SEC = EU_JUMP_SEC && schema.sections.some((x) => x.id === EU_JUMP_SEC) ? EU_JUMP_SEC : 'ident';
  EU_JUMP_SEC = '';
  const nav = schema.sections.map((s) => {
    const c = (EU_REC.completion && EU_REC.completion.per[s.id]) || { filled: 0, required: s.req };
    return `<div class="eu-nav-item${s.id === EU_SEC ? ' active' : ''}" onclick="euSec('${s.id}')"><span>${esc(s.title)}</span><span class="eu-badge">${c.required ? c.filled + '/' + c.required : '✓'}</span></div>`;
  }).join('');
  return `
  <div class="eu-head">
    <div>
      <div style="font-weight:700;font-size:16px">${id ? '编辑' : '添加'}欧盟电池护照 <span style="color:#9ca3af;font-weight:normal;font-size:12px">${esc(EU_REC.no || '未编号')}</span></div>
      <div style="font-size:12px;color:#6b7280;margin-top:4px">第13条第6款 (B) 项 附件XIII · <b>电池护照</b> · ${esc(euCategoryLabel(EU_REC.data))}　|　当前 <b>${(EU_REC.completion && EU_REC.completion.filled) || 0} / ${schema.requiredTotal}</b> 必填 ${euBadge(EU_REC.status)}</div>
      <div class="bar" style="margin-top:8px"><div class="fill" style="width:${(EU_REC.completion && EU_REC.completion.pct) || 0}%"></div></div>
    </div>
    <div style="display:flex;gap:8px;align-items:flex-start">
      ${EU_REC.id && EU_REC.qrUrl ? `<button class="btn secondary" onclick="euQr('${EU_REC.id}')">二维码</button><a class="btn secondary" href="/p/eu/${EU_REC.qrToken}" target="_blank">预览护照页</a>` : ''}
      <button class="btn secondary" onclick="euSave(false)">保存草稿</button>
      <button class="btn" style="background:#0f766e" onclick="euSave(true)">${EU_REC.status === 'active' ? '更新并重新签发' : '创建数字产品护照'}</button>
      <button class="btn secondary" onclick="go('eu/list')">取消</button>
    </div>
  </div>
  <div class="eu-layout">
    <div class="eu-nav">${nav}</div>
    <div class="eu-main" id="euMain"></div>
  </div>`;
}
function euSec(id) {
  EU_SEC = id;
  document.querySelectorAll('.eu-nav-item').forEach((el) => el.classList.toggle('active', el.getAttribute('onclick').includes("'" + id + "'")));
  euRenderSection();
}
function euFieldInput(f, v) {
  const req = f.req ? ' <span style="color:#e11d48">*</span>' : '';
  const hint = f.hint ? `<div class="hint">${esc(f.hint)}</div>` : '';
  const name = 'f_' + f.k;
  if (f.type === 'textarea') return `<div class="form-item full"><label>${esc(f.label)}${req} <span class="en">${esc(f.en || '')}</span></label><textarea name="${name}" rows="${f.rows || 3}" placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea>${hint}</div>`;
  if (f.type === 'select') {
    const opts = (f.options || []).map((o) => `<option value="${esc(o[0])}" ${String(v) === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('');
    return `<div class="form-item"><label>${esc(f.label)}${req} <span class="en">${esc(f.en || '')}</span></label><select name="${name}">${v !== '' && !(f.options || []).some((o) => String(o[0]) === String(v)) ? `<option value="${esc(v)}" selected>${esc(v)}</option>` : ''}${opts}</select>${hint}</div>`;
  }
  const type = f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'url' ? 'url' : 'text';
  const step = f.type === 'number' ? ' step="any"' : '';
  return `<div class="form-item"><label>${esc(f.label)}${req} <span class="en">${esc(f.en || '')}</span></label><input type="${type}"${step} name="${name}" value="${esc(v)}" placeholder="${esc(f.placeholder || '')}" />${hint}</div>`;
}
function euRenderSection() {
  const s = EU_SCHEMA.sections.find((x) => x.id === EU_SEC);
  const main = document.getElementById('euMain');
  if (!s || !main) return;
  const c = (EU_REC.completion && EU_REC.completion.per[s.id]) || { filled: 0, required: s.req };
  const fields = s.fields.map((f) => euFieldInput(f, (EU_REC.data || {})[f.k])).join('');
  const basic = s.id === 'ident' ? `
    <div class="form-grid" style="margin-bottom:14px;background:#f8fafc;padding:12px;border-radius:8px">
      <div class="form-item"><label>护照产品名称 <span style="color:#e11d48">*</span></label><input id="euProductName" value="${esc(EU_REC.productName)}" /></div>
      <div class="form-item"><label>GTIN-14（产品标识，同步到标识符）</label><input id="euGtin" value="${esc(EU_REC.gtin)}" oninput="document.querySelector('[name=f_gtin]').value=this.value" /></div>
      <div class="form-item"><label>序列号</label><input id="euSerial" value="${esc(EU_REC.serial)}" /></div>
      <div class="form-item"><label>关联电池实例（可选）</label><select id="euBattery"><option value="">不关联</option></select></div>
      <div class="form-item"><label>客户（电池厂商）<span style="color:#e11d48">*</span></label>
        <div style="display:flex;gap:6px"><select id="euCustomer" style="flex:1" onchange="euCustomerPick()"><option value="">请选择客户</option></select><button class="btn secondary" type="button" onclick="euCustomerAdd()">新增</button></div>
        <div class="hint">欧盟登记时用这个客户的服务账号提交，护照登记在该客户名下</div></div>
    </div>` : '';
  main.innerHTML = `
    <div class="panel">
      <div class="panel-head" style="align-items:flex-start">
        <div><div class="title">${esc(s.title)} <span class="en" style="font-weight:normal">${esc(s.en || '')}</span></div>
          ${s.ref ? `<div style="font-size:12px;color:#6b7280;margin-top:4px">${esc(s.ref)}</div>` : ''}</div>
        <div class="badge ${c.required ? (c.filled === c.required ? 'green' : 'orange') : 'gray'}">${c.filled} / ${c.required} 必填</div>
      </div>
      <div class="panel-body">
        ${s.hint ? `<div class="eu-hint">${esc(s.hint)}</div>` : ''}
        ${basic}
        <div class="form-grid">${fields}</div>
      </div>
    </div>`;
  if (s.id === 'ident') {
    API.get('/customers', { pageSize: 200 }).then((d) => { EU_CUSTOMERS = d.list || []; euCustomerFill(); }).catch(() => {});
    API.get('/batteries', { pageSize: 200 }).then((d) => {
      const sel = document.getElementById('euBattery');
      if (!sel) return;
      sel.innerHTML = '<option value="">不关联</option>' + (d.list || []).map((b) => `<option value="${b.id}" ${EU_REC.batteryId === b.id ? 'selected' : ''}>${esc(b.serial)} ${esc(b.gtin || '')}</option>`).join('');
    }).catch(() => {});
  }
}
// 护照所属的客户（电池厂商）：欧盟登记用该客户的服务账号提交，护照登记在该客户名下
let EU_CUSTOMERS = [];
function euCustomerFill() {
  const sel = document.getElementById('euCustomer');
  if (!sel) return;
  sel.innerHTML = '<option value="">请选择客户</option>' + EU_CUSTOMERS.map((c) => `<option value="${c.id}" ${EU_REC.customerId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
}
function euCustomerPick() {
  const sel = document.getElementById('euCustomer');
  EU_REC.customerId = sel.value;
  // 制造商名称为空时，带入所选客户的名称
  const mf = document.querySelector('#euMain [name=f_manufacturerName]');
  const c = EU_CUSTOMERS.find((x) => x.id === sel.value);
  if (mf && !mf.value.trim() && c) mf.value = c.name;
}
async function euCustomerAdd() {
  const name = (prompt('客户（电池厂商）名称', '') || '').trim();
  if (!name) return;
  try {
    const c = await API.post('/customers', { name });
    EU_CUSTOMERS = EU_CUSTOMERS.concat([c]);
    EU_REC.customerId = c.id;
    euCustomerFill();
    toast('已新增客户「' + name + '」，联系人等信息可在「客户管理」中补充');
  } catch (e) { toast(e.message, 'error'); }
}
function euCollect() {
  const data = Object.assign({}, EU_REC.data || {});
  document.querySelectorAll('#euMain [name^="f_"]').forEach((el) => { data[el.name.slice(2)] = el.value; });
  const pn = document.getElementById('euProductName'); if (pn) { EU_REC.productName = pn.value.trim(); data.productName = EU_REC.productName; }
  const gt = document.getElementById('euGtin'); if (gt) { EU_REC.gtin = gt.value.trim(); data.gtin = data.gtin || EU_REC.gtin; }
  const se = document.getElementById('euSerial'); if (se) EU_REC.serial = se.value.trim();
  const bt = document.getElementById('euBattery'); if (bt) EU_REC.batteryId = bt.value;
  const cu = document.getElementById('euCustomer'); if (cu) EU_REC.customerId = cu.value;
  return data;
}
async function euSave(issue) {
  const data = euCollect();
  if (!EU_REC.productName) return toast('请填写护照产品名称', 'error');
  try {
    let rec;
    if (EU_REC.id) rec = await API.put('/eu-passports/' + EU_REC.id, { productName: EU_REC.productName, gtin: EU_REC.gtin, serial: EU_REC.serial, batteryId: EU_REC.batteryId, customerId: EU_REC.customerId || '', data });
    else rec = await API.post('/eu-passports', { productName: EU_REC.productName, gtin: EU_REC.gtin, serial: EU_REC.serial, batteryId: EU_REC.batteryId, customerId: EU_REC.customerId || '', data });
    if (issue) {
      rec = await API.post('/eu-passports/' + rec.id + '/issue', {});
      toast(rec.missingFields && rec.missingFields.length ? '已签发，仍有 ' + rec.missingFields.length + ' 项必填未填写' : '护照已签发，二维码已生效');
    } else toast('草稿已保存');
    go('eu/list');
  } catch (e) { toast(e.message, 'error'); }
}

/* ---------- 欧盟登记册（DPP Registry）---------- */
const EU_REG_STATUS = { PENDING: '排队中', PROCESSING: '处理中', COMPLETED: '已完成', ERROR: '处理异常' };
const EU_SUBGROUP = { EV: '电动汽车电池 (EV)', LMT: '轻型交通工具电池 (LMT)', IND: '工业电池 (IND)' };

// 登记册连接设置：按客户（电池厂商）分别保存。每个客户在欧盟登记册用自己的名义完成机构验证，
// 再创建服务账号并登记本系统为它生成的公钥；系统用该客户的服务账号提交，护照就登记在该客户名下。
let EU_REG_CID = '';   // 当前正在配置的客户
let EU_REG_PUB = '';   // 当前显示的公钥（新生成的，或已保存私钥对应的公钥）
function euRegStatusTag(c) {
  if (c.ready) return '<span class="badge green">已就绪</span>';
  if (c.configured) return '<span class="badge orange">未完成</span>';
  return '<span class="badge gray">未配置</span>';
}
async function euRegConfig(customerId) {
  let ov;
  try { ov = await API.get('/dpp-registry/overview'); } catch (e) { return toast(e.message, 'error'); }
  const list = ov.customers || [];
  if (customerId) EU_REG_CID = customerId;
  else if (!list.some((c) => c.customerId === EU_REG_CID)) EU_REG_CID = list[0] ? list[0].customerId : '';
  let c = null;
  if (EU_REG_CID) {
    try { c = await API.get('/dpp-registry/config', { customerId: EU_REG_CID }); } catch (e) { return toast(e.message, 'error'); }
  }
  EU_REG_PUB = (c && c.publicPem) || '';
  const cur = list.find((x) => x.customerId === EU_REG_CID) || { name: '' };
  const opts = list.map((x) => `<option value="${esc(x.customerId)}" ${x.customerId === EU_REG_CID ? 'selected' : ''}>${esc(x.name)}${x.ready ? '' : x.configured ? '（未完成）' : '（未配置）'}</option>`).join('');
  const tags = list.map((x) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px dashed #eef2f7"><span style="word-break:break-all">${esc(x.name)}</span>${euRegStatusTag(x)}</div>`).join('');
  const form = !c ? `<div class="reg-box info">还没有客户。请点「新增客户」，或到「客户管理」中添加电池厂商后再配置。</div>` : `
  <div style="font-size:13px;font-weight:600;margin:16px 0 8px">客户「${esc(cur.name)}」的登记册服务账号</div>
  <div class="form-grid">
    <div class="form-item"><label>登记环境</label><select id="regEnv">${c.envs.map((e) => `<option value="${e.key}" ${e.key === c.env ? 'selected' : ''}>${esc(e.label)}</option>`).join('')}</select></div>
    <div class="form-item"><label>登记人名称（registrantIdentity）</label><input id="regRid" value="${esc(c.registrantIdentity)}" placeholder="电池厂商的公司全称" /><div class="hint">登记这本护照并对它负责的经营者的名称，填该电池厂商的公司全称；留空则用客户名称</div></div>
    <div class="form-item"><label>Client ID（服务账号）</label><input id="regCid" value="${esc(c.clientId)}" /></div>
    <div class="form-item"><label>Key ID（kid）</label><input id="regKid" value="${esc(c.kid)}" /></div>
    <div class="form-item" style="grid-column:1/-1"><label>私钥（PEM）${c.hasPrivateKey ? '— 已保存，留空则不修改' : ''}</label><textarea id="regKey" rows="3" placeholder="-----BEGIN PRIVATE KEY-----" style="font-family:monospace;font-size:11px"></textarea></div>
  </div>
  <div style="margin-top:12px;padding:10px 12px;border:1px dashed #d1d5db;border-radius:8px">
    <div style="font-size:13px;font-weight:600">这个客户的密钥对</div>
    <div style="font-size:12px;color:#6b7280;line-height:1.7;margin-top:2px">每个客户单独一套。点「生成密钥对」后，点「保存设置」把私钥存入本系统；再把下方显示的公钥登记到该客户在欧盟登记册的服务账号里（上传 public.pem 或粘贴公钥内容），然后把登记册给出的 Client ID 和 Key ID 填到上面。私钥不要外传。</div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap">
      <button class="btn secondary" onclick="euRegGenKey()">生成密钥对</button>
      <span id="regGenMsg" style="font-size:12px;color:#6b7280"></span>
    </div>
    <div id="regPub" style="display:none;margin-top:8px">
      <div style="font-size:12px;color:#6b7280;margin-bottom:4px">公钥（登记到欧盟登记册）</div>
      <textarea id="regPubText" readonly rows="6" style="width:100%;box-sizing:border-box;padding:8px;font-family:monospace;font-size:11px;background:#f8fafc;border:1px solid #d1d5db;border-radius:6px"></textarea>
      <div style="display:flex;gap:8px;margin-top:6px">
        <button class="btn secondary" onclick="euRegPubCopy()">复制公钥</button>
        <button class="btn secondary" onclick="euRegPubDownload()">下载 public.pem</button>
      </div>
    </div>
  </div>
  <div id="regTest"></div>
  <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
    <button class="btn secondary" onclick="euRegTest()">保存并测试连接</button>
    <button class="btn" onclick="euRegSave()">保存设置</button>
  </div>`;
  const html = `
  <div style="font-size:12px;color:#6b7280;line-height:1.7;margin-bottom:12px;background:#f8fafc;padding:10px;border-radius:8px">
    护照登记在谁的名下：每个客户（电池厂商）在欧盟 DPP 登记册（<a href="https://registry.product-passport.ec.europa.eu/" target="_blank" rel="noopener">正式环境</a> ·
    <a href="https://registry.acc.product-passport.ec.europa.eu/" target="_blank" rel="noopener">测试环境</a>）用自己的名义开户并完成机构验证，再创建服务账号。
    这里按客户分别保存各自的 Client ID、Key ID 和私钥；提交登记时，系统用护照所属客户的账号提交，护照就登记在该客户名下。建议先在测试环境走通，再切换正式环境。</div>
  <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px">
    <select id="regCustomer" style="flex:1" onchange="euRegConfig(this.value)">${opts}</select>
    <button class="btn secondary" onclick="euRegCustomerAdd()">＋ 新增客户</button>
  </div>
  <div class="form-item"><label>护照访问地址（https，所有客户共用）</label><input id="regBase" value="${esc((c && c.publicBaseUrl) || ov.publicBaseUrl || location.origin)}" placeholder="https://report-system-ra7y.onrender.com" /></div>
  ${form}
  <div style="margin-top:16px;font-size:12px;color:#6b7280">各客户的登记设置状态</div>
  <div style="margin-top:4px;max-height:150px;overflow:auto">${tags || '<div style="color:#9ca3af;padding:4px 0">暂无客户</div>'}</div>`;
  showModal('欧盟登记册登记设置（按客户）', html);
  const pub = document.getElementById('regPub');
  if (pub && EU_REG_PUB) { pub.style.display = ''; document.getElementById('regPubText').value = EU_REG_PUB; }
}
async function euRegCustomerAdd() {
  const name = (prompt('客户（电池厂商）名称', '') || '').trim();
  if (!name) return;
  try {
    const c = await API.post('/customers', { name });
    toast('已新增客户「' + name + '」');
    euRegConfig(c.id);
  } catch (e) { toast(e.message, 'error'); }
}
// 在本机浏览器生成服务账号密钥对（P-256 / ES256）：私钥填入设置，公钥用于登记到欧盟登记册
async function euRegGenKey() {
  const msg = document.getElementById('regGenMsg');
  try {
    if (!window.crypto || !window.crypto.subtle) throw new Error('当前浏览器不支持，请换用 Edge 或 Chrome');
    if ((document.getElementById('regKey').value.trim() || EU_REG_PUB) && !confirm('这个客户已经有一套密钥。重新生成后，必须把新公钥重新登记到欧盟登记册并更新 Key ID，否则无法提交登记。继续吗？')) return;
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const b64 = (buf) => btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/(.{64})/g, '$1\n');
    const priv = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
    const pub = await crypto.subtle.exportKey('spki', pair.publicKey);
    document.getElementById('regKey').value = '-----BEGIN PRIVATE KEY-----\n' + b64(priv) + '\n-----END PRIVATE KEY-----\n';
    EU_REG_PUB = '-----BEGIN PUBLIC KEY-----\n' + b64(pub) + '\n-----END PUBLIC KEY-----\n';
    document.getElementById('regPub').style.display = '';
    document.getElementById('regPubText').value = EU_REG_PUB;
    msg.textContent = '已生成（P-256 / ES256）。请点「保存设置」，再把公钥登记到欧盟登记册。';
  } catch (e) { msg.textContent = '生成失败：' + e.message; }
}
async function euRegPubCopy() {
  try { await navigator.clipboard.writeText(EU_REG_PUB); toast('公钥已复制'); }
  catch (e) { const t = document.getElementById('regPubText'); t.focus(); t.select(); toast('请按 Ctrl+C 复制'); }
}
function euRegPubDownload() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([EU_REG_PUB], { type: 'application/x-pem-file' }));
  a.download = 'public.pem';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function euRegSave() {
  if (!EU_REG_CID) { toast('请先选择客户', 'error'); return false; }
  const body = {
    customerId: EU_REG_CID,
    env: document.getElementById('regEnv').value,
    publicBaseUrl: document.getElementById('regBase').value.trim(),
    registrantIdentity: document.getElementById('regRid').value.trim(),
    clientId: document.getElementById('regCid').value.trim(),
    kid: document.getElementById('regKid').value.trim(),
    privateKey: document.getElementById('regKey').value.trim()
  };
  try {
    const v = await API.put('/dpp-registry/config', body);
    toast(v.complete ? '已保存，这个客户的登记设置已齐全' : '已保存，这个客户的登记设置还没填完（还缺服务账号信息）');
    return true;
  } catch (e) { toast(e.message, 'error'); return false; }
}
async function euRegTest() {
  const box = document.getElementById('regTest');
  if (!box) return;
  box.innerHTML = '<div class="reg-box info">正在连接登记册…</div>';
  if (!(await euRegSave())) { box.innerHTML = ''; return; }
  try {
    const r = await API.post('/dpp-registry/test', { customerId: EU_REG_CID });
    if (r.ok) {
      const bat = (r.groups || []).find((g) => g.code === 'BATTERIES');
      const subs = ((bat && bat.productSubGroups) || []).map((s) => s.code).join('、');
      box.innerHTML = `<div class="reg-box ok">连接成功（${esc(r.env === 'prod' ? '正式环境' : '测试环境')}）：这个客户的服务账号验证通过，可登记的产品组 ${subs ? 'BATTERIES（' + esc(subs) + '）' : esc((r.groups || []).map((g) => g.code).join('、') || '—')}。</div>`;
    } else box.innerHTML = `<div class="reg-box bad">连接失败：${esc(r.message)}${r.correlationId ? '<br>登记册关联编号：' + esc(r.correlationId) : ''}</div>`;
  } catch (e) { box.innerHTML = `<div class="reg-box bad">连接失败：${esc(e.message)}</div>`; }
}

// 单份护照：就绪检查、登记册数据预览、提交登记、处理结果
async function euReg(id) {
  let d;
  try { d = await API.get('/eu-passports/' + id + '/dpp'); } catch (e) { return toast(e.message, 'error'); }
  const r = d.registry;
  // 未关联客户时，登记人名称随客户缺失：上面已提示先选客户，这里不再重复列出
  const missing = (d.missing || []).filter((x) => !!d.customerId || x.path !== 'registrantIdentity');
  const missHtml = d.error
    ? `<div class="reg-box bad">${esc(d.error)}</div>`
    : missing.length
      ? `<div class="reg-box warn">还有 <b>${missing.length}</b> 项登记册要求的数据未就绪，补齐后才能提交：</div>
         <div class="reg-miss">${missing.map((x) => `<div><span>✗ ${esc(x.label)}</span>${x.k ? `<a href="javascript:;" onclick="euRegFix('${id}','${x.k}')">去补填</a>` : (x.path === 'registrantIdentity' ? `<a href="javascript:;" onclick="euRegConfig('${esc(d.customerId)}')">去设置</a>` : '')}</div>`).join('')}</div>`
      : `<div class="reg-box ok">登记册要求的 ${d.subgroup ? EU_SUBGROUP[d.subgroup] : ''} 数据已全部就绪。</div>`;
  const warnHtml = (d.warnings && d.warnings.length) ? `<div class="reg-box warn">${d.warnings.map((w) => '<div>· ' + esc(w) + '</div>').join('')}</div>` : '';
  const cfgHtml = !d.customerId
    ? `<div class="reg-box warn">这份护照还没有关联客户（电池厂商）。欧盟登记必须登记在电池厂商名下，请先在护照的「标识」页选择客户。</div>`
    : d.configComplete ? '' : `<div class="reg-box warn">客户「${esc(d.customerName || '')}」还没有配置欧盟登记册服务账号，<a href="javascript:;" onclick="euRegConfig('${esc(d.customerId)}')">去设置</a>。</div>`;
  const result = r ? euRegResultHtml(r) : '';
  const canSubmit = d.ok && !d.error && !!d.customerId && d.configComplete && d.registryState !== 'processing';
  showModal('提交欧盟登记册', `
  <div style="font-size:13px;margin-bottom:10px">产品 <b>${esc(d.productName || '')}</b> <span style="color:#6b7280">${esc(d.no || '')}</span> · 登记在 <b>${esc(d.customerName || '未关联客户')}</b> 名下 · 制造商 ${esc((d.doc && d.doc.manufacturerIdentification && d.doc.manufacturerIdentification.manufacturerName) || '-')}<br>护照地址 <a href="${esc(d.upi)}?format=json" target="_blank" rel="noopener" style="word-break:break-all">${esc(d.upi)}</a></div>
  ${cfgHtml}${missHtml}${warnHtml}
  <details style="margin:12px 0"><summary style="cursor:pointer;color:#374151">登记册读取的护照数据（官方 JSON 格式）</summary>
    <pre class="reg-pre">${esc(JSON.stringify(d.doc, null, 2))}</pre></details>
  <div id="regResult">${result}</div>
  <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
    ${r && r.taskId ? '<button class="btn secondary" onclick="euRegRefresh(\'' + id + '\')">刷新处理结果</button>' : ''}
    <button class="btn secondary" onclick="closeModal()">关闭</button>
    <button class="btn" style="background:#1d4ed8;${canSubmit ? '' : 'opacity:.45;cursor:not-allowed'}" ${canSubmit ? `onclick="euRegSubmit(['${id}'])"` : 'disabled'}>提交到欧盟登记册</button>
  </div>`);
}
function euRegResultHtml(r) {
  if (!r || !r.taskId) return '';
  const good = r.outcome === 'SUCCEEDED';
  const box = r.status === 'COMPLETED' ? (good ? 'ok' : 'bad') : (r.status === 'ERROR' ? 'bad' : 'info');
  const items = (r.items || []);
  const itemHtml = items.length ? `<table style="margin-top:8px"><thead><tr><th>#</th><th>护照地址</th><th>登记册返回</th></tr></thead><tbody>${items.map((x) => `<tr><td>${x.index != null ? x.index + 1 : ''}</td><td style="word-break:break-all;max-width:260px;font-size:11px">${esc(x.upi || '-')}</td><td><div>${esc(x.message || '')} <span style="color:#9ca3af">${esc(x.code || '')}</span></div>${(x.details || []).map((d) => `<div style="font-size:11px;color:#991b1b">· ${esc(d.message || '')} ${esc(d.code || '')}</div>`).join('')}</td></tr>`).join('')}</tbody></table>` : '';
  return `<div class="reg-box ${box}">
    <div>登记册已受理：任务 <b>${esc(r.taskId)}</b> · 状态 <b>${esc(EU_REG_STATUS[r.status] || r.status || '处理中')}</b>${r.outcome ? ' · 结果 <b>' + (good ? '登记成功' : '未通过') + '</b>' : ''}</div>
    ${r.customerName ? `<div style="margin-top:4px;font-size:12px;color:#6b7280">登记在 ${esc(r.customerName)} 名下</div>` : ''}
    ${r.outcomeMessage ? `<div style="margin-top:4px">${esc(r.outcomeMessage)} <span style="color:#9ca3af">${esc(r.code || '')}</span></div>` : ''}
    <div style="margin-top:4px;color:#6b7280;font-size:12px">提交时间 ${esc((r.submittedAt || '').replace('T', ' ').slice(0, 19) || '-')} · 最近查询 ${esc((r.checkedAt || '').replace('T', ' ').slice(0, 19) || '-')}${r.compliant != null ? ' · 合格 ' + r.compliant + ' / 不合格 ' + r.nonCompliant : ''}</div>
    ${r.lastError ? `<div style="margin-top:4px;color:#991b1b">查询失败：${esc(r.lastError)}</div>` : ''}
    ${itemHtml}
  </div>`;
}
function euRegFix(id, k) {
  const sec = EU_SCHEMA.sections.find((s) => s.fields.some((f) => f.k === k)) || EU_SCHEMA.sections.find((s) => s.id === 'ident');
  EU_JUMP_SEC = sec ? sec.id : 'ident';
  closeModal();
  go('eu/edit/' + id);
}
async function euRegSubmit(ids) {
  let targets = [];
  try {
    const sel = ids || euSelected();
    const list = (await API.get('/eu-passports', { pageSize: 200 })).list || [];
    targets = sel.length ? list.filter((x) => sel.includes(x.id)) : list.filter((x) => x.status === 'active');
  } catch (e) { return toast(e.message, 'error'); }
  if (!targets.length) return toast('没有已签发、可提交登记的护照', 'error');
  if (!confirm('将 ' + targets.length + ' 份护照提交到欧盟登记册？\n提交前系统会逐份检查登记册要求的数据，未就绪的护照会被跳过，并提示缺哪几项。')) return;
  let r;
  try { r = await API.post('/eu-passports/registry-submit', { ids: targets.map((x) => x.id) }); } catch (e) { return toast(e.message, 'error'); }
  const skipped = r.skipped || [], failed = r.failed || [], tasks = r.tasks || [];
  const html = `
  <div class="reg-box ${tasks.length ? 'ok' : 'bad'}">登记册已受理 <b>${r.submitted}</b> 份${skipped.length ? '，跳过 ' + skipped.length + ' 份' : ''}${failed.length ? '，提交失败 ' + failed.reduce((s, t) => s + t.count, 0) + ' 份' : ''}。</div>
  ${tasks.map((t) => `<div style="margin-top:10px;font-size:13px">· ${esc(t.customerName || '')} ${esc(t.no || '')} ${esc(t.productName || '')}：任务 <b>${esc(t.taskId)}</b>${t.outcome ? '，' + esc(t.outcome === 'SUCCEEDED' ? '登记成功' : '未通过' + (t.outcomeMessage ? '：' + t.outcomeMessage : '')) : '，登记册处理中（可在「欧盟登记」中刷新结果）'}</div>`).join('')}
  ${failed.map((t) => `<div class="reg-box bad" style="margin-top:10px">${esc(t.no || '')} 提交失败：${esc(t.message)}</div>`).join('')}
  ${skipped.length ? `<div style="margin-top:12px;font-weight:600">未提交的护照</div><table style="margin-top:6px"><thead><tr><th>护照</th><th>原因</th></tr></thead><tbody>${skipped.map((s) => `<tr><td>${esc(s.no || '')} ${esc(s.productName || '')}</td><td>${esc(s.reason)}</td></tr>`).join('')}</tbody></table>` : ''}
  <div style="display:flex;justify-content:flex-end;margin-top:14px"><button class="btn" onclick="closeModal();reload()">知道了</button></div>`;
  showModal('提交欧盟登记册结果', html);
}
async function euRegRefresh(id) {
  closeModal();
  try { await API.post('/eu-passports/' + id + '/registry-refresh', {}); } catch (e) { toast(e.message, 'error'); }
  euReg(id);
}
