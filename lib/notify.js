'use strict';
const db = require('./db');
const auth = require('./auth');
const util = require('./util');
const crypto = require('crypto');

// ===== 报告签发通知：邮件 / 短信 / 微信 / QQ / 第三方接口 =====
// 每家公司一条配置（notifySettings），各渠道在「通知设置」中填写账号后启用。
// 每次发送写一条通知记录（notifyLogs），失败的可以重发。

const CHANNELS = [['email', '邮件'], ['sms', '短信'], ['wechat', '微信'], ['qq', 'QQ'], ['api', '第三方接口']];
const LOG_STATUS = { sent: ['已发送', 'green'], failed: ['发送失败', 'red'], skipped: ['未发送', 'gray'] };
// 留空表示保持原值的字段（密钥、Webhook 地址等）
const KEEP_IF_BLANK = ['pass', 'accessKeyId', 'accessKeySecret', 'secret', 'key', 'token', 'webhook'];

function settingsOf(companyId) {
  return db.get('notifySettings', 'ns_' + companyId) || { companyId, auto: true, email: {}, sms: {}, wechat: {}, qq: {}, api: {} };
}
const has = (v) => !!(v && String(v).trim());
function publicSettings(s) {
  const pick = (o, keys) => { const r = {}; for (const k of keys) r[k] = o[k] == null ? '' : o[k]; return r; };
  return {
    auto: s.auto !== false,
    channels: {
      email: Object.assign(pick(s.email, ['enabled', 'host', 'port', 'secure', 'user', 'fromName']), { hasPass: has(s.email.pass) }),
      sms: Object.assign(pick(s.sms, ['enabled', 'provider', 'signName', 'templateCode', 'templateVars']), { hasAccessKeyId: has(s.sms.accessKeyId), hasAccessKeySecret: has(s.sms.accessKeySecret), hasWebhook: has(s.sms.webhook) }),
      wechat: Object.assign(pick(s.wechat, ['enabled', 'provider', 'appid', 'templateId', 'templateData']), { hasSecret: has(s.wechat.secret), hasWebhook: has(s.wechat.webhook) }),
      qq: Object.assign(pick(s.qq, ['enabled', 'provider']), { hasKey: has(s.qq.key), hasWebhook: has(s.qq.webhook) }),
      api: Object.assign(pick(s.api, ['enabled', 'url']), { hasToken: has(s.api.token) })
    }
  };
}
// 渠道是否已配置完整：返回 '' 表示可用，否则返回缺少的内容
function missingOf(ch, code) {
  const c = ch || {};
  if (code === 'email') return (c.host && c.user && c.pass) ? '' : 'SMTP 服务器、账号、密码（或授权码）';
  if (code === 'sms') {
    if (c.provider === 'webhook') return c.webhook ? '' : '短信转发接口地址';
    return (c.accessKeyId && c.accessKeySecret && c.signName && c.templateCode) ? '' : '阿里云 AccessKey、短信签名、模板编号（或改用短信转发接口）';
  }
  if (code === 'wechat') {
    if (c.provider === 'mp') return (c.appid && c.secret && c.templateId) ? '' : '公众号 AppID、AppSecret、模板编号';
    if (c.provider === 'webhook') return c.webhook ? '' : '微信转发接口地址';
    return c.webhook ? '' : '企业微信群机器人 Webhook 地址';
  }
  if (code === 'qq') return (c.provider === 'webhook' ? (c.webhook ? '' : 'QQ 转发接口地址') : (c.key ? '' : 'Qmsg 的 KEY'));
  if (code === 'api') return c.url ? '' : '第三方接口地址';
  return '未知渠道';
}

function render(tpl, vars) { return String(tpl || '').replace(/\$\{(\w+)\}/g, (m, k) => (vars[k] == null ? '' : vars[k])); }
function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// 通知内容与可用变量
function buildMessage(rec, company, customer, base) {
  const vars = {
    no: rec.no || '', title: rec.title || '', customer: customer ? customer.name : '', company: company ? company.name : '',
    date: String(rec.publishedAt || rec.updatedAt || '').slice(0, 10), verifyUrl: base + '/r/' + rec.qrToken
  };
  const text = '【' + vars.company + '】' + vars.customer + '，您好！报告 ' + vars.no + '（' + vars.title + '）已于 ' + vars.date + ' 签发。' +
    '请打开以下链接在线验证并查看报告：' + vars.verifyUrl;
  return { vars, text };
}

async function httpJson(url, opt) {
  opt = opt || {};
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opt.timeout || 15000);
  try {
    const r = await fetch(url, { method: opt.method || 'POST', headers: opt.headers || {}, body: opt.body, signal: ctrl.signal });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { /* 非 JSON 响应 */ }
    return { status: r.status, json, text: String(text || '').slice(0, 300) };
  } finally { clearTimeout(timer); }
}
const errOf = (e) => (e && e.name === 'AbortError') ? '请求超时' : (e && /fetch failed/i.test(e.message) ? '网络连接失败' : ((e && e.message) || '发送失败'));

// ---- 各渠道发送：返回 { ok, error, detail } ----
async function sendEmail(c, msg, target) {
  let nodemailer;
  try { nodemailer = require('nodemailer'); } catch (e) { return { ok: false, error: '服务器未安装邮件组件（nodemailer）' }; }
  if (!target) return { ok: false, error: '客户没有填写邮箱' };
  try {
    const port = Number(c.port) || 465;
    const transport = nodemailer.createTransport({
      host: c.host, port, secure: c.secure === false || c.secure === 'false' ? false : port === 465,
      auth: { user: c.user, pass: c.pass }, connectionTimeout: 15000, socketTimeout: 20000
    });
    const info = await transport.sendMail({
      from: { name: c.fromName || msg.vars.company || c.user, address: c.user },
      to: target, subject: '检测报告 ' + msg.vars.no + ' 已签发（' + msg.vars.company + '）',
      text: msg.text,
      html: '<div style="font-family:Arial,\'Microsoft YaHei\',sans-serif;font-size:14px;line-height:1.8;color:#333">' +
        '<p>' + escHtml(msg.vars.customer) + '，您好！</p>' +
        '<p>报告 <b>' + escHtml(msg.vars.no) + '</b>（' + escHtml(msg.vars.title) + '）已于 ' + escHtml(msg.vars.date) + ' 签发。</p>' +
        '<p>请点击下方链接在线验证并查看报告：</p>' +
        '<p><a href="' + escHtml(msg.vars.verifyUrl) + '">' + escHtml(msg.vars.verifyUrl) + '</a></p>' +
        '<p style="color:#888;font-size:12px;margin-top:24px">' + escHtml(msg.vars.company) + '<br />本邮件由系统自动发送，请勿直接回复。</p></div>'
    });
    return { ok: true, detail: '已提交 ' + info.accepted.length + ' 个收件地址' };
  } catch (e) { return { ok: false, error: errOf(e) }; }
}

// 阿里云短信：RPC 签名（HMAC-SHA1）
function aliyunSign(params, secret) {
  const enc = (s) => encodeURIComponent(String(s)).replace(/\+/g, '%20').replace(/\*/g, '%2A').replace(/%7E/g, '~');
  const query = Object.keys(params).sort().map((k) => enc(k) + '=' + enc(params[k])).join('&');
  const toSign = 'GET&' + enc('/') + '&' + enc(query);
  const sig = crypto.createHmac('sha1', secret + '&').update(toSign).digest('base64');
  return 'https://dysmsapi.aliyuncs.com/?' + query + '&Signature=' + enc(sig);
}
async function sendSms(c, msg, target) {
  if (!target) return { ok: false, error: '客户没有填写手机号' };
  let tplVars = {};
  try { tplVars = JSON.parse(c.templateVars || '{"no":"${no}"}'); } catch (e) { return { ok: false, error: '短信模板变量不是有效的 JSON' }; }
  const params = {};
  for (const k of Object.keys(tplVars)) params[k] = render(tplVars[k], msg.vars);
  if (c.provider === 'webhook') {
    try {
      const r = await httpJson(c.webhook, { body: JSON.stringify({ phone: target, params, reportNo: msg.vars.no, content: msg.text }), headers: { 'Content-Type': 'application/json' } });
      if (r.status >= 200 && r.status < 300) return { ok: true, detail: r.text.slice(0, 120) };
      return { ok: false, error: '接口返回 HTTP ' + r.status + ' ' + r.text.slice(0, 120) };
    } catch (e) { return { ok: false, error: errOf(e) }; }
  }
  const q = {
    Action: 'SendSms', Version: '2017-05-25', RegionId: 'cn-hangzhou', PhoneNumbers: target, SignName: c.signName, TemplateCode: c.templateCode,
    TemplateParam: JSON.stringify(params), Format: 'JSON', AccessKeyId: c.accessKeyId,
    SignatureMethod: 'HMAC-SHA1', Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), SignatureVersion: '1.0', SignatureNonce: util.token(16)
  };
  try {
    const r = await httpJson(aliyunSign(q, c.accessKeySecret), { method: 'GET' });
    const j = r.json || {};
    if (j.Code === 'OK') return { ok: true, detail: '请求号 ' + (j.RequestId || '') };
    return { ok: false, error: (j.Code ? j.Code + '：' : '') + (j.Message || r.text) };
  } catch (e) { return { ok: false, error: errOf(e) }; }
}

async function sendWechat(c, msg, target) {
  if (c.provider === 'mp') {
    if (!target) return { ok: false, error: '客户没有填写微信 OpenID' };
    let data = {};
    try { data = JSON.parse(c.templateData || '{"character_string1":{"value":"${no}"}}'); } catch (e) { return { ok: false, error: '模板字段不是有效的 JSON' }; }
    const body = {};
    for (const k of Object.keys(data)) body[k] = { value: render(typeof data[k] === 'string' ? data[k] : (data[k] && data[k].value) || '', msg.vars) };
    try {
      const tokenRes = await httpJson('https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=' + encodeURIComponent(c.appid) + '&secret=' + encodeURIComponent(c.secret), { method: 'GET' });
      const accessToken = tokenRes.json && tokenRes.json.access_token;
      if (!accessToken) return { ok: false, error: '获取公众号 access_token 失败：' + ((tokenRes.json && tokenRes.json.errmsg) || tokenRes.text) };
      const r = await httpJson('https://api.weixin.qq.com/cgi-bin/message/template/send?access_token=' + accessToken, {
        body: JSON.stringify({ touser: target, template_id: c.templateId, url: msg.vars.verifyUrl, data: body }), headers: { 'Content-Type': 'application/json' }
      });
      if (r.json && r.json.errcode === 0) return { ok: true, detail: '消息号 ' + (r.json.msgid || '') };
      return { ok: false, error: (r.json && r.json.errmsg) || r.text };
    } catch (e) { return { ok: false, error: errOf(e) }; }
  }
  if (c.provider === 'webhook') {
    try {
      const r = await httpJson(c.webhook, { body: JSON.stringify({ openid: target || '', reportNo: msg.vars.no, title: msg.vars.title, content: msg.text, url: msg.vars.verifyUrl }), headers: { 'Content-Type': 'application/json' } });
      return (r.status >= 200 && r.status < 300) ? { ok: true, detail: r.text.slice(0, 120) } : { ok: false, error: '接口返回 HTTP ' + r.status + ' ' + r.text.slice(0, 120) };
    } catch (e) { return { ok: false, error: errOf(e) }; }
  }
  // 企业微信群机器人
  try {
    const r = await httpJson(c.webhook, { body: JSON.stringify({ msgtype: 'text', text: { content: msg.text } }), headers: { 'Content-Type': 'application/json' } });
    if (r.json && r.json.errcode === 0) return { ok: true, detail: '已推送到企业微信群' };
    return { ok: false, error: (r.json && r.json.errmsg) || r.text };
  } catch (e) { return { ok: false, error: errOf(e) }; }
}

async function sendQq(c, msg, target) {
  if (c.provider === 'webhook') {
    try {
      const r = await httpJson(c.webhook, { body: JSON.stringify({ qq: target || '', reportNo: msg.vars.no, content: msg.text, url: msg.vars.verifyUrl }), headers: { 'Content-Type': 'application/json' } });
      return (r.status >= 200 && r.status < 300) ? { ok: true, detail: r.text.slice(0, 120) } : { ok: false, error: '接口返回 HTTP ' + r.status + ' ' + r.text.slice(0, 120) };
    } catch (e) { return { ok: false, error: errOf(e) }; }
  }
  if (!target) return { ok: false, error: '客户没有填写 QQ 号' };
  try {
    const r = await httpJson('https://qmsg.zendee.cn/send/' + c.key, {
      body: 'qq=' + encodeURIComponent(target) + '&msg=' + encodeURIComponent(msg.text), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    if (r.json && (r.json.success === true || r.json.code === 0)) return { ok: true, detail: '已提交 QQ 通知' };
    return { ok: false, error: (r.json && (r.json.reason || r.json.msg)) || r.text };
  } catch (e) { return { ok: false, error: errOf(e) }; }
}

async function sendApi(c, msg, payload) {
  const headers = { 'Content-Type': 'application/json' };
  if (c.token) { headers.Authorization = 'Bearer ' + c.token; headers['X-Token'] = c.token; }
  try {
    const r = await httpJson(c.url, { body: JSON.stringify(payload), headers, timeout: 20000 });
    return (r.status >= 200 && r.status < 300) ? { ok: true, detail: r.text.slice(0, 120) } : { ok: false, error: '接口返回 HTTP ' + r.status + ' ' + r.text.slice(0, 120) };
  } catch (e) { return { ok: false, error: errOf(e) }; }
}

function targetOf(code, customer) {
  const c = customer || {};
  if (code === 'email') return c.email || '';
  if (code === 'sms') return c.phone || '';
  if (code === 'wechat') return c.wechatOpenId || '';
  if (code === 'qq') return c.qq || '';
  return '';
}

function writeLog(o) {
  const arr = db.coll('notifyLogs');
  const rec = Object.assign({ id: util.uid('nl'), at: util.nowISO() }, o);
  arr.push(rec);
  if (arr.length > 3000) arr.splice(0, arr.length - 2000);
  db.persist(['notifyLogs']);
  return rec;
}

// 发送一条报告通知到指定渠道；needTarget 的渠道缺少联系方式时记为「未发送」
async function sendOne(code, cfg, rec, msg, customer, payload) {
  const ch = cfg[code] || {};
  const missing = missingOf(ch, code);
  if (missing) return { ok: false, skipped: true, error: '渠道未配置：' + missing };
  const target = targetOf(code, customer);
  const needTarget = code === 'email' || code === 'sms' || (code === 'qq' && ch.provider !== 'webhook') || (code === 'wechat' && ch.provider === 'mp');
  if (needTarget && !target) return { ok: false, skipped: true, error: { email: '客户没有填写邮箱', sms: '客户没有填写手机号', qq: '客户没有填写 QQ 号', wechat: '客户没有填写微信 OpenID' }[code] };
  if (code === 'email') return sendEmail(ch, msg, target);
  if (code === 'sms') return sendSms(ch, msg, target);
  if (code === 'wechat') return sendWechat(ch, msg, target);
  if (code === 'qq') return sendQq(ch, msg, target);
  return sendApi(ch, msg, payload);
}

async function notifyReport(rec, opt) {
  const companyId = rec.companyId;
  const cfg = settingsOf(companyId);
  if (opt.trigger === 'auto' && cfg.auto === false) return [];      // 已关闭自动通知
  const company = db.get('companies', companyId);
  const customer = rec.customerId ? db.get('customers', rec.customerId) : null;
  const msg = buildMessage(rec, company, customer, opt.base || '');
  const payload = {
    event: 'report.published', reportNo: rec.no, title: rec.title, status: rec.status, issuedAt: rec.publishedAt || rec.updatedAt,
    companyName: company ? company.name : '', verifyUrl: msg.vars.verifyUrl,
    customer: customer ? { name: customer.name, contact: customer.contact, phone: customer.phone, email: customer.email, qq: customer.qq, wechatOpenId: customer.wechatOpenId } : null
  };
  const codes = (opt.channels && opt.channels.length) ? opt.channels : CHANNELS.map((x) => x[0]);
  const out = [];
  for (const code of codes) {
    if (!CHANNELS.some((x) => x[0] === code)) continue;
    const ch = cfg[code] || {};
    if (opt.respectEnabled !== false && !ch.enabled) continue;
    const r = await sendOne(code, cfg, rec, msg, customer, payload);
    const logRec = writeLog({
      companyId, reportId: rec.id, reportNo: rec.no, channel: code, target: targetOf(code, customer),
      status: r.ok ? 'sent' : (r.skipped ? 'skipped' : 'failed'), error: r.error || '', detail: r.detail || '',
      trigger: opt.trigger || 'manual', by: opt.by || ''
    });
    out.push(Object.assign({ id: logRec.id, channel: code }, r));
  }
  return out;
}

async function handle(ctx, res, h) {
  const { match, log } = h;
  const p = ctx.path, m = ctx.method;
  if (p !== '/notify' && !p.startsWith('/notify/')) return;
  if (!ctx.user.companyId) return util.fail(res, '平台管理员没有所属公司，请用公司账号使用通知功能');
  const companyId = ctx.user.companyId;

  if (m === 'GET' && p === '/notify/settings') {
    const s = settingsOf(companyId);
    const pub = publicSettings(s);
    const ready = {};
    for (const [code] of CHANNELS) { const miss = missingOf(s[code], code); ready[code] = { ready: !miss, missing: miss, enabled: !!(s[code] && s[code].enabled) }; }
    return util.ok(res, Object.assign(pub, { ready, channelList: CHANNELS }));
  }
  if (m === 'PUT' && p === '/notify/settings') {
    if (!auth.hasPerm(ctx.user, 'setting')) return util.fail(res, '无权修改通知设置', 200, 403);
    const b = ctx.body || {};
    const cur = settingsOf(companyId);
    const next = { companyId, auto: b.auto !== false, updatedAt: util.nowISO() };
    for (const code of ['email', 'sms', 'wechat', 'qq', 'api']) {
      const inc = b[code] || {};
      const merged = Object.assign({}, cur[code]);
      for (const k of Object.keys(inc)) {
        if (inc[k] === undefined) continue;
        if (KEEP_IF_BLANK.includes(k) && !String(inc[k]).trim()) continue;     // 密钥留空 = 保持原值
        merged[k] = inc[k];
      }
      // 未提交「启用」开关时保持原状
      merged.enabled = inc.enabled === undefined ? !!merged.enabled : !!inc.enabled;
      const miss = missingOf(merged, code);
      if (merged.enabled && miss) return util.fail(res, CHANNELS.find((x) => x[0] === code)[1] + '通知缺少：' + miss);
      next[code] = merged;
    }
    const arr = db.coll('notifySettings');
    next.id = 'ns_' + companyId;
    const i = arr.findIndex((x) => x.id === next.id);
    if (i >= 0) arr[i] = next; else arr.push(next);
    await db.persist(['notifySettings']);
    log(ctx, 'update', '通知设置：自动通知' + (next.auto ? '开' : '关') + '，启用渠道 ' + ['email', 'sms', 'wechat', 'qq', 'api'].filter((c) => next[c].enabled).map((c) => CHANNELS.find((x) => x[0] === c)[1]).join('、'));
    const pub = publicSettings(next);
    const ready = {};
    for (const [code] of CHANNELS) { const miss = missingOf(next[code], code); ready[code] = { ready: !miss, missing: miss, enabled: !!next[code].enabled }; }
    return util.ok(res, Object.assign(pub, { ready }));
  }

  // 发送测试消息：发到指定的邮箱 / 手机号等
  if (m === 'POST' && p === '/notify/test') {
    if (!auth.hasPerm(ctx.user, 'setting')) return util.fail(res, '无权测试通知渠道', 200, 403);
    const b = ctx.body || {};
    const code = String(b.channel || '');
    const cfg = settingsOf(companyId);
    const miss = missingOf(cfg[code], code);
    if (miss) return util.fail(res, '该渠道还未配置：' + miss);
    const target = String(b.target || '').trim();
    const customer = { email: target, phone: target, qq: target, wechatOpenId: target };
    const fake = { id: 'test', no: 'TEST-001', title: '通知测试', qrToken: '', companyId };
    const msg = { vars: { no: 'TEST-001', title: '通知测试', customer: ctx.user.name || '', company: (db.get('companies', companyId) || {}).name || '', date: util.nowISO().slice(0, 10), verifyUrl: (ctx.base || '') + '/r/test' }, text: '这是一条来自检测报告系统的通知测试消息，收到说明渠道配置正确。' };
    const r = await sendOne(code, cfg, fake, msg, customer, { event: 'notify.test', by: ctx.user.name || ctx.user.username, at: util.nowISO() });
    log(ctx, 'notify-test', '测试' + (CHANNELS.find((x) => x[0] === code) || ['', code])[1] + '通知：' + (r.ok ? '成功' : '失败（' + r.error + '）'));
    return r.ok ? util.ok(res, { ok: true, message: '发送成功' + (r.detail ? '：' + r.detail : '') }) : util.fail(res, r.error || '发送失败');
  }

  // 给某份报告的客户发送通知
  if (m === 'POST' && p === '/notify/send') {
    if (!auth.hasPerm(ctx.user, 'report')) return util.fail(res, '无权发送报告通知', 200, 403);
    const b = ctx.body || {};
    const rec = db.get('reports', String(b.reportId || ''));
    if (!rec || (rec.companyId !== companyId)) return util.fail(res, '报告不存在');
    const customer = rec.customerId ? db.get('customers', rec.customerId) : null;
    if (!customer) return util.fail(res, '该报告没有关联客户，请先编辑报告的客户');
    const out = await notifyReport(rec, { base: ctx.base, channels: Array.isArray(b.channels) ? b.channels : [], trigger: 'manual', by: ctx.user.name || ctx.user.username, respectEnabled: false });
    const sent = out.filter((x) => x.ok).length, skipped = out.filter((x) => x.skipped).length;
    log(ctx, 'notify-send', '报告 ' + rec.no + '：发送通知 ' + sent + ' 个渠道' + (skipped ? '，' + skipped + ' 个渠道未发送' : ''));
    return util.ok(res, { sent, skipped, failed: out.length - sent - skipped, results: out });
  }
  if (m === 'POST' && p === '/notify/resend') {
    if (!auth.hasPerm(ctx.user, 'report')) return util.fail(res, '无权发送报告通知', 200, 403);
    const lrec = db.get('notifyLogs', String((ctx.body || {}).id || ''));
    if (!lrec || lrec.companyId !== companyId) return util.fail(res, '通知记录不存在');
    const rec = db.get('reports', lrec.reportId);
    if (!rec) return util.fail(res, '原报告已不存在');
    const out = await notifyReport(rec, { base: ctx.base, channels: [lrec.channel], trigger: 'resend', by: ctx.user.name || ctx.user.username, respectEnabled: false });
    return util.ok(res, out[0] || {});
  }

  if (m === 'GET' && (p === '/notify/logs' || p === '/notify/status')) {
    const rec = ctx.query.reportId ? db.get('reports', String(ctx.query.reportId)) : null;
    let rows = db.list('notifyLogs').filter((x) => x.companyId === companyId);
    if (rec) rows = rows.filter((x) => x.reportId === rec.id);
    const channel = String(ctx.query.channel || ''), status = String(ctx.query.status || '');
    if (channel) rows = rows.filter((x) => x.channel === channel);
    if (status) rows = rows.filter((x) => x.status === status);
    rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const pageSize = Math.min(200, parseInt(ctx.query.pageSize, 10) || 20);
    const page = Math.max(1, parseInt(ctx.query.page, 10) || 1);
    const data = { list: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, statusLabels: LOG_STATUS };
    if (p === '/notify/status' && rec) {
      const customer = rec.customerId ? db.get('customers', rec.customerId) : null;
      const cfg = settingsOf(companyId);
      data.report = { id: rec.id, no: rec.no, title: rec.title, status: rec.status };
      data.customer = customer ? { name: customer.name, email: customer.email || '', phone: customer.phone || '', qq: customer.qq || '', wechatOpenId: customer.wechatOpenId || '' } : null;
      data.targets = {}; for (const [code] of CHANNELS) data.targets[code] = targetOf(code, customer);
      data.channels = CHANNELS.map(([code, name]) => ({ code, name, missing: missingOf(cfg[code], code), enabled: !!(cfg[code] && cfg[code].enabled), needTarget: code === 'email' || code === 'sms' || (code === 'qq' && (cfg.qq || {}).provider !== 'webhook') || (code === 'wechat' && (cfg.wechat || {}).provider === 'mp') }));
      data.auto = cfg.auto !== false;
    }
    return util.ok(res, data);
  }

  return util.fail(res, '接口不存在: ' + m + ' ' + p, 200, 404);
}

module.exports = { handle, notifyReport, missingOf, targetOf, CHANNELS, LOG_STATUS, buildMessage, aliyunSign };
