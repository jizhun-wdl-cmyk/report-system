'use strict';
const db = require('./db');
const auth = require('./auth');
const util = require('./util');

// ===== AI / OCR 报告助手 =====
// 模型接口：OpenAI 兼容的 Chat Completions（接口地址、密钥、模型在「AI 设置」中配置，保存在本系统）。
// 未配置模型时，文字识别退化为「本地规则识别」：按字段名称在文本中查找取值，不上传任何内容。

const SYN = {
  title: ['报告名称', '报告标题'],
  client: ['委托单位', '委托方', '委托客户', '客户名称', 'Client', 'Applicant'],
  sampleName: ['样品名称', '样品', 'Sample'],
  sampleModel: ['样品型号', '型号', '规格型号', 'Model'],
  model: ['电池型号', '产品型号', '型号', '规格型号', 'Model'],
  productName: ['产品名称', '产品', 'Product'],
  capacity: ['标称容量', '额定容量', '容量', 'Capacity'],
  voltage: ['标称电压', '额定电压', '电压', 'Voltage'],
  chemistry: ['电芯化学体系', '化学体系', '化学成分', 'Chemistry'],
  batteryType: ['电池类型', '电池种类'],
  testItems: ['检测项目', '测试项目', '检验项目', 'Tests'],
  testStandard: ['检测依据', '判定标准', '判定依据', '依据标准', 'Standard'],
  standard: ['判定依据', '判定标准', '检测依据', '依据标准', '编制依据', 'Standard'],
  conclusion: ['检测结论', '鉴定结论', '结论', 'Conclusion'],
  testDate: ['检测日期', '签发日期', '鉴定日期', 'Date'],
  signer: ['授权签字人', '签字人', '编制人', 'Signer'],
  unNumber: ['UN编号', 'UN 编号', 'UN No.', 'UN Number'],
  hazardClass: ['危险类别', '危险性类别'],
  transportClass: ['运输类别', '包装等级', '运输类别/包装等级'],
  packaging: ['包装说明', '包装', 'Packaging'],
  composition: ['成分', '组分', '成分/组分信息'],
  sections: ['包含章节', '章节']
};

function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function stripLabel(label) { return String(label || '').replace(/[（(][^）)]*[）)]/g, '').trim(); }

function cleanText(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .split('\n')
    .map((l) => l.replace(/[\t ]+/g, ' ').replace(/\u3000/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function normDate(v) {
  const m = String(v).match(/(\d{4})\s*[年\-\/.]\s*(\d{1,2})\s*[月\-\/.]\s*(\d{1,2})/);
  return m ? m[1] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0') : v;
}

// 在清洗后的文本里按字段名称查找取值（先逐行找「名称：值」，再在全文找）
function findValue(cleaned, labels, allLabels) {
  const lines = cleaned.split('\n');
  const cut = (v) => {
    let out = String(v).trim();
    for (const lab of allLabels) {
      const mm = out.match(new RegExp('\\s+' + escRe(lab) + '\\s*[:：]', 'i'));
      if (mm && mm.index > 0) out = out.slice(0, mm.index);
    }
    return out.replace(/\s+$/, '');
  };
  for (const lab of labels) {
    const withColon = new RegExp('^\\W*' + escRe(lab) + '\\s*[:：]\\s*(.*)$', 'i');
    const noColon = new RegExp('^' + escRe(lab) + '\\s+\\S.*$', 'i');
    for (let i = 0; i < lines.length; i++) {
      const mm = lines[i].match(withColon);
      if (mm) {
        let v = cut(mm[1]);
        if (!v && i + 1 < lines.length) v = cut(lines[i + 1]);   // 值写在下一行
        if (v) return v;
      } else {
        const m2 = lines[i].match(noColon);
        if (m2) return cut(lines[i].slice(lab.length));
      }
    }
  }
  for (const lab of labels) {
    const mm = cleaned.match(new RegExp('(?:^|\\n|\\s)' + escRe(lab) + '\\s*[:：]\\s*([^\\n]{1,300})', 'i'));
    if (mm && mm[1].trim()) return cut(mm[1]);
  }
  return '';
}

function ruleExtract(cleaned, fields) {
  const labelsOf = (f) => Array.from(new Set([String(f.label || '').trim(), stripLabel(f.label)].concat((SYN[f.key] || []).map(stripLabel)).filter(Boolean)));
  const allLabels = fields.flatMap(labelsOf);
  const out = {}, found = {};
  for (const f of fields) {
    let v = findValue(cleaned, labelsOf(f), allLabels);
    if (v && f.type === 'date') v = normDate(v);
    out[f.key] = v;
    found[f.key] = !!v;
  }
  return { fields: out, found };
}

function parseJson(text) {
  let s = String(text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { return null; }
}

function settingsOf(companyId) {
  const rec = db.get('aiSettings', 'ais_' + companyId);
  return rec || { companyId, baseUrl: '', apiKey: '', model: '', visionModel: '' };
}
function configured(cfg) { return !!(cfg.baseUrl && cfg.apiKey && cfg.model); }
function publicSettings(cfg) {
  return { configured: configured(cfg), baseUrl: cfg.baseUrl || '', model: cfg.model || '', visionModel: cfg.visionModel || '', hasKey: !!cfg.apiKey, hasVision: !!(cfg.apiKey && cfg.baseUrl && cfg.visionModel) };
}

async function chat(cfg, messages, opt) {
  opt = opt || {};
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opt.timeout || 60000);
  const t0 = Date.now();
  try {
    const r = await fetch(String(cfg.baseUrl).replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
      body: JSON.stringify({ model: opt.model || cfg.model, messages, temperature: 0.2, max_tokens: opt.maxTokens || 3000 }),
      signal: ctrl.signal
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && (j.error.message || j.error.code)) || ('模型接口返回 HTTP ' + r.status));
    const text = j.choices && j.choices[0] && j.choices[0].message ? j.choices[0].message.content : '';
    if (!text) throw new Error('模型没有返回内容');
    return { text: String(text).trim(), usage: j.usage || {}, ms: Date.now() - t0 };
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('模型接口响应超时');
    throw new Error(/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET/.test(e.message) ? '连接模型接口失败，请检查接口地址与网络' : e.message);
  } finally { clearTimeout(timer); }
}

function record(ctx, feature, mode, ms, usage) {
  const arr = db.coll('aiUsage');
  arr.push({
    id: util.uid('aiu'), companyId: ctx.user.companyId, feature, mode, ms,
    promptTokens: (usage && usage.prompt_tokens) || 0, completionTokens: (usage && usage.completion_tokens) || 0,
    at: util.nowISO()
  });
  if (arr.length > 3000) arr.splice(0, arr.length - 2000);
  db.persist(['aiUsage']);
}

function usageOf(companyId) {
  const month = util.nowISO().slice(0, 7);
  const rows = db.list('aiUsage').filter((x) => x.companyId === companyId && String(x.at || '').slice(0, 7) === month);
  const byFeature = {};
  for (const x of rows) byFeature[x.feature] = (byFeature[x.feature] || 0) + 1;
  return { month, calls: rows.length, byFeature };
}

// 识别文本 → 字段取值：有模型时让模型提取并用规则结果补缺；没有模型时只用规则
async function extract(ctx, text, typeId) {
  const type = db.get('reportTypes', typeId);
  if (!type) return { error: '报告类型不存在' };
  const fields = type.fields || [];
  const cleaned = cleanText(text);
  if (!cleaned) return { error: '没有可识别的文字' };
  const rules = ruleExtract(cleaned, fields);
  const cfg = settingsOf(ctx.user.companyId);
  const result = { cleaned, fields: rules.fields, sources: {}, mode: 'rules', notice: '', model: '', title: '' };
  for (const f of fields) result.sources[f.key] = rules.found[f.key] ? 'rule' : '';

  if (configured(cfg)) {
    try {
      const r = await chat(cfg, [
        { role: 'system', content: '你是检测报告录入助手。从用户给出的文本中提取报告各字段的取值。只输出一个 JSON 对象，键为字段 key，值为字符串（原样摘录，不要改写、不要翻译、不要推测）；文本中没有的字段输出空字符串。' },
        { role: 'user', content: '报告类型：' + type.name + '\n字段：' + JSON.stringify(fields.map((f) => ({ key: f.key, label: f.label }))) + '\n\n文本：\n' + cleaned.slice(0, 15000) }
      ]);
      const j = parseJson(r.text);
      if (!j) throw new Error('模型返回的内容无法解析');
      for (const f of fields) {
        const ai = j[f.key] != null ? String(j[f.key]).trim() : '';
        const rule = result.fields[f.key];
        if (ai && rule) { result.fields[f.key] = ai.length >= rule.length ? ai : rule; result.sources[f.key] = 'both'; }
        else if (ai) { result.fields[f.key] = f.type === 'date' ? normDate(ai) : ai; result.sources[f.key] = 'ai'; }
        else if (rule) result.sources[f.key] = 'rule';
      }
      result.mode = 'ai'; result.model = cfg.model;
      record(ctx, 'extract', 'ai', r.ms, r.usage);
    } catch (e) {
      result.notice = '模型提取未成功（' + e.message + '），以下为本地规则识别结果';
      record(ctx, 'extract', 'rules', 0);
    }
  } else {
    result.notice = '未配置 AI 模型接口，当前为本地规则识别：按字段名称在文本中查找取值，识别结果请人工核对';
    record(ctx, 'extract', 'rules', 0);
  }
  // 文本里出现的本公司客户，便于直接关联
  const customers = db.list('customers').filter((c) => c.companyId === ctx.user.companyId && c.name && cleaned.includes(c.name)).map((c) => ({ id: c.id, name: c.name }));
  result.customers = customers.slice(0, 5);
  result.customerId = customers.length ? customers[0].id : '';
  result.title = type.name;
  result.missing = fields.filter((f) => f.required && !result.fields[f.key]).map((f) => f.label);
  result.labels = {}; for (const f of fields) result.labels[f.key] = f.label;
  return result;
}

async function handle(ctx, res, h) {
  const { log } = h;
  const p = ctx.path, m = ctx.method;
  if (p !== '/ai' && !p.startsWith('/ai/')) return;
  if (!ctx.user.companyId) return util.fail(res, '平台管理员没有所属公司，请用公司账号使用 AI 报告助手');

  if (m === 'GET' && p === '/ai/settings') {
    return util.ok(res, Object.assign(publicSettings(settingsOf(ctx.user.companyId)), { usage: usageOf(ctx.user.companyId) }));
  }
  if (m === 'PUT' && p === '/ai/settings') {
    if (!auth.hasPerm(ctx.user, 'setting')) return util.fail(res, '无权修改 AI 设置', 200, 403);
    const b = ctx.body || {};
    const rec = settingsOf(ctx.user.companyId);
    rec.baseUrl = String(b.baseUrl || '').trim().replace(/\/+$/, '');
    rec.model = String(b.model || '').trim();
    rec.visionModel = String(b.visionModel || '').trim();
    if (b.apiKey) rec.apiKey = String(b.apiKey).trim();
    if ((rec.baseUrl && !rec.model) || (rec.model && !rec.baseUrl)) return util.fail(res, '接口地址与模型名称需要同时填写');
    if (rec.baseUrl && !/^https?:\/\//i.test(rec.baseUrl)) return util.fail(res, '接口地址需要以 http:// 或 https:// 开头');
    rec.updatedAt = util.nowISO();
    const arr = db.coll('aiSettings');
    if (!arr.some((x) => x.id === rec.id)) { rec.id = 'ais_' + ctx.user.companyId; arr.push(rec); }
    await db.persist(['aiSettings']);
    log(ctx, 'update', 'AI 设置：' + (configured(rec) ? '已配置 ' + rec.model : '未配置完整'));
    return util.ok(res, publicSettings(rec));
  }
  if (m === 'POST' && p === '/ai/test') {
    if (!auth.hasPerm(ctx.user, 'setting')) return util.fail(res, '无权测试 AI 设置', 200, 403);
    const cfg = settingsOf(ctx.user.companyId);
    if (!configured(cfg)) return util.ok(res, { ok: false, message: '请先填写并保存接口地址、API Key 与模型名称' });
    try {
      const r = await chat(cfg, [{ role: 'user', content: '请只回复：OK' }], { maxTokens: 20, timeout: 30000 });
      log(ctx, 'ai-test', '测试 AI 连接：成功');
      return util.ok(res, { ok: true, message: '连接成功，用时 ' + r.ms + ' 毫秒', reply: r.text.slice(0, 50) });
    } catch (e) {
      log(ctx, 'ai-test', '测试 AI 连接：失败（' + e.message + '）');
      return util.ok(res, { ok: false, message: e.message });
    }
  }

  if (m === 'POST' && p === '/ai/extract') {
    if (!auth.hasPerm(ctx.user, 'report')) return util.fail(res, '无权使用报告识别', 200, 403);
    const b = ctx.body || {};
    const r = await extract(ctx, b.text, String(b.typeId || ''));
    if (r.error) return util.fail(res, r.error);
    log(ctx, 'ai-extract', 'AI 识别报告字段（' + r.mode + '）：' + (r.title || '') + '，识别 ' + Object.values(r.sources).filter(Boolean).length + ' 项');
    return util.ok(res, r);
  }
  if (m === 'POST' && p === '/ai/ocr') {
    if (!auth.hasPerm(ctx.user, 'report')) return util.fail(res, '无权使用报告识别', 200, 403);
    const cfg = settingsOf(ctx.user.companyId);
    if (!(cfg.apiKey && cfg.baseUrl && cfg.visionModel)) {
      return util.fail(res, '图片识别需要先在「AI 设置」中配置支持看图的视觉模型；也可以把图片上的文字复制出来，粘贴到文本框里识别');
    }
    const image = String((ctx.body || {}).image || '');
    const im = image.match(/^data:image\/(png|jpe?g|webp|bmp);base64,([A-Za-z0-9+/=]+)$/i);
    if (!im) return util.fail(res, '图片格式不支持，请上传 PNG / JPG / WebP 图片');
    if (image.length > 8 * 1024 * 1024) return util.fail(res, '图片过大，请压缩到 6MB 以内');
    try {
      const r = await chat(cfg, [
        { role: 'user', content: [
          { type: 'text', text: '这是一张检测报告、委托单或测试记录的图片。请逐字识别其中的全部文字，保持原有的行列顺序输出，表格按每行一项输出；不要总结、不要翻译、不要补充图片上没有的内容。' },
          { type: 'image_url', image_url: { url: image } }
        ] }
      ], { model: cfg.visionModel, maxTokens: 4000, timeout: 90000 });
      record(ctx, 'ocr', 'ai', r.ms, r.usage);
      const out = await extract(ctx, r.text, String((ctx.body || {}).typeId || ''));
      if (out.error) return util.fail(res, out.error);
      out.ocrText = r.text;
      log(ctx, 'ai-ocr', 'AI 图片识别报告：识别文字 ' + r.text.length + ' 字');
      return util.ok(res, out);
    } catch (e) {
      log(ctx, 'ai-ocr', 'AI 图片识别失败：' + e.message);
      return util.fail(res, '图片识别失败：' + e.message);
    }
  }
  if (m === 'POST' && (p === '/ai/polish' || p === '/ai/conclusion')) {
    if (!auth.hasPerm(ctx.user, 'report')) return util.fail(res, '无权使用 AI 报告助手', 200, 403);
    const cfg = settingsOf(ctx.user.companyId);
    if (!configured(cfg)) return util.fail(res, '此功能需要 AI 模型，请先在「AI 设置」中配置接口地址、API Key 与模型名称');
    const b = ctx.body || {};
    let messages;
    if (p === '/ai/polish') {
      const text = String(b.text || '').trim();
      if (!text) return util.fail(res, '请先填写或识别出检测结论');
      messages = [
        { role: 'system', content: '你是检测机构的报告审核工程师。把用户给出的检测结论改写得规范、简洁、客观，保留原有的事实与判定，不新增未经检测的结论，不改变合格与否的判断。只输出改写后的结论文字。' },
        { role: 'user', content: text }
      ];
    } else {
      const type = db.get('reportTypes', String(b.typeId || ''));
      if (!type) return util.fail(res, '报告类型不存在');
      const fields = {};
      for (const f of (type.fields || [])) { const v = String((b.fields || {})[f.key] || '').trim(); if (v && f.key !== 'conclusion') fields[f.label] = v; }
      if (!Object.keys(fields).length) return util.fail(res, '请先识别或填写报告字段，再生成结论草稿');
      messages = [
        { role: 'system', content: '你是检测机构的报告编制助手。根据给出的报告字段起草「检测结论」草稿。只能依据给出的检测项目与判定依据表述；字段不足以判断是否合格时，写明需由工程师补充判定，不得断言合格或不合格。只输出结论文字。' },
        { role: 'user', content: '报告类型：' + type.name + '\n字段：' + JSON.stringify(fields, null, 2) }
      ];
    }
    try {
      const r = await chat(cfg, messages);
      record(ctx, p === '/ai/polish' ? 'polish' : 'conclusion', 'ai', r.ms, r.usage);
      log(ctx, p === '/ai/polish' ? 'ai-polish' : 'ai-conclusion', p === '/ai/polish' ? 'AI 润色检测结论' : 'AI 起草检测结论');
      return util.ok(res, { text: r.text, model: cfg.model });
    } catch (e) {
      return util.fail(res, '模型调用失败：' + e.message);
    }
  }

  return util.fail(res, '接口不存在: ' + m + ' ' + p, 200, 404);
}

module.exports = { handle, cleanText, ruleExtract, parseJson };
