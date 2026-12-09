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

async function euListHtml() {
  let list = [];
  try { list = (await API.get('/eu-passports', { pageSize: 200 })).list || []; } catch (e) { return `<div class="empty">${esc(e.message)}</div>`; }
  const total = list.length, active = list.filter((x) => x.status === 'active').length;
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
      <td><a href="javascript:;" onclick="go('eu/edit/${r.id}')">${esc(r.productName)}</a><div style="font-size:11px;color:#9ca3af">${esc(r.no)}</div></td>
      <td>${esc(INDUSTRY_LABEL[r.industry] || r.industry || '-')}</td>
      <td><span class="badge ${p === 100 ? 'green' : 'orange'}">${c.filled} / ${c.required} 必填</span>
        <div class="bar" style="margin-top:4px;width:90px"><div class="fill" style="width:${p}%"></div></div></td>
      <td>${euBadge(r.status)}</td>
      <td>${(r.scans && r.scans.length) || 0}</td>
      <td class="ops">
        <a class="btn sm secondary" href="/p/eu/${r.qrToken}" target="_blank" title="护照页">👁</a>
        <button class="btn sm secondary" onclick="euQr('${r.id}')" title="二维码">▣</button>
        <a class="btn sm secondary" href="/api/eu-passports/${r.id}/doc?lang=zh" target="_blank" title="DoC">📑</a>
        <a class="btn sm secondary" href="/api/eu-passports/${r.id}/doc?lang=en" target="_blank" title="DoC (EN)">📄</a>
        <button class="btn sm secondary" onclick="go('eu/edit/${r.id}')" title="编辑">✎</button>
        <button class="btn sm danger" onclick="euDel('${r.id}')" title="删除">🗑</button>
      </td></tr>`;
  }).join('') : `<tr><td colspan="8" class="empty">暂无护照，点击右上角「添加产品」开始创建</td></tr>`;
  return `
  <div class="cards">
    <div class="stat-card"><div class="num">${total}</div><div class="lbl">产品总数</div></div>
    <div class="stat-card"><div class="num">${active}</div><div class="lbl">活跃护照</div></div>
    <div class="stat-card"><div class="num">${pct}%</div><div class="lbl">必填项完成率</div></div>
    <div class="stat-card"><div class="num">${scans}</div><div class="lbl">扫码确认次数</div></div>
  </div>
  <div class="panel">
    <div class="panel-head">
      <div class="title">欧盟电池二维码护照 <small style="font-weight:normal;color:#9ca3af">ESPR (EU) 2024/1781 第13条 · 附件XIII · 电池条例 (EU) 2023/1542</small></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" onclick="go('eu/new')">＋ 添加产品</button>
        <button class="btn secondary" onclick="euBatchQr()">下载二维码</button>
        <select id="euDocLang" style="padding:6px;border:1px solid #d1d5db;border-radius:6px">${['en', 'de', 'fr', 'es', 'it', 'nl', 'pl', 'zh'].map((l) => `<option value="${l}">${l.toUpperCase()}</option>`).join('')}</select>
        <a class="btn secondary" href="javascript:;" onclick="euDocs(false)">下载符合性声明</a>
        <button class="btn secondary" onclick="euDocs(true)">批量签发 DoC</button>
        <a class="btn" style="background:#0f766e" href="/api/eu-passports/export">导出到欧盟登记册</a>
      </div>
    </div>
    <div class="panel-body">
      <table><thead><tr><th></th><th>产品标识</th><th>产品</th><th>行业</th><th>合规</th><th>状态</th><th>扫码</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table>
      <div style="margin-top:12px;color:#9ca3af;font-size:12px">二维码指向各护照的公开页（/p/eu/…），扫码后按手机系统语言自动显示 26 国语言版本；「导出到欧盟登记册」生成 JSON 数据包，正式登记仍需通过欧盟 DPP 登记册或授权服务提供商提交。</div>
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
  EU_SEC = 'ident';
  const nav = schema.sections.map((s) => {
    const c = (EU_REC.completion && EU_REC.completion.per[s.id]) || { filled: 0, required: s.req };
    return `<div class="eu-nav-item${s.id === EU_SEC ? ' active' : ''}" onclick="euSec('${s.id}')"><span>${esc(s.title)}</span><span class="eu-badge">${c.required ? c.filled + '/' + c.required : '✓'}</span></div>`;
  }).join('');
  return `
  <div class="eu-head">
    <div>
      <div style="font-weight:700;font-size:16px">${id ? '编辑' : '添加'}欧盟电池护照 <span style="color:#9ca3af;font-weight:normal;font-size:12px">${esc(EU_REC.no || '未编号')}</span></div>
      <div style="font-size:12px;color:#6b7280;margin-top:4px">第13条第6款 (B) 项 附件XIII · <b>电池护照</b> · 通用便携式　|　当前 <b>${(EU_REC.completion && EU_REC.completion.filled) || 0} / ${schema.requiredTotal}</b> 必填 ${euBadge(EU_REC.status)}</div>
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
    API.get('/batteries', { pageSize: 200 }).then((d) => {
      const sel = document.getElementById('euBattery');
      if (!sel) return;
      sel.innerHTML = '<option value="">不关联</option>' + (d.list || []).map((b) => `<option value="${b.id}" ${EU_REC.batteryId === b.id ? 'selected' : ''}>${esc(b.serial)} ${esc(b.gtin || '')}</option>`).join('');
    }).catch(() => {});
  }
}
function euCollect() {
  const data = Object.assign({}, EU_REC.data || {});
  document.querySelectorAll('#euMain [name^="f_"]').forEach((el) => { data[el.name.slice(2)] = el.value; });
  const pn = document.getElementById('euProductName'); if (pn) { EU_REC.productName = pn.value.trim(); data.productName = EU_REC.productName; }
  const gt = document.getElementById('euGtin'); if (gt) { EU_REC.gtin = gt.value.trim(); data.gtin = data.gtin || EU_REC.gtin; }
  const se = document.getElementById('euSerial'); if (se) EU_REC.serial = se.value.trim();
  const bt = document.getElementById('euBattery'); if (bt) EU_REC.batteryId = bt.value;
  return data;
}
async function euSave(issue) {
  const data = euCollect();
  if (!EU_REC.productName) return toast('请填写护照产品名称', 'error');
  try {
    let rec;
    if (EU_REC.id) rec = await API.put('/eu-passports/' + EU_REC.id, { productName: EU_REC.productName, gtin: EU_REC.gtin, serial: EU_REC.serial, batteryId: EU_REC.batteryId, data });
    else rec = await API.post('/eu-passports', { productName: EU_REC.productName, gtin: EU_REC.gtin, serial: EU_REC.serial, batteryId: EU_REC.batteryId, data });
    if (issue) {
      rec = await API.post('/eu-passports/' + rec.id + '/issue', {});
      toast(rec.missingFields && rec.missingFields.length ? '已签发，仍有 ' + rec.missingFields.length + ' 项必填未填写' : '护照已签发，二维码已生效');
    } else toast('草稿已保存');
    go('eu/list');
  } catch (e) { toast(e.message, 'error'); }
}
