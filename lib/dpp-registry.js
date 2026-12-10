'use strict';
/*
 * 欧盟数字产品护照登记册（DPP Registry）接口对接
 * 依据（2026-10-30 发布，2026-11-16 公告）：
 *   - DPP Registry Service API 1.0.0（openapi-dpp-registry-public.yml）：POST /api/v1/dpp/submission
 *   - DPP Registry Activity Dashboard API 1.0.0：GET /api/v1/tasks/{taskId}、/api/v1/tasks/{taskId}/items
 *   - Service Account Technical Integration Guide：OAuth 2.0 client_credentials + private_key_jwt（ES256/ES384/ES512）
 * 前提：经济运营商务必先在登记册完成机构验证并创建服务账号（本系统不能代为完成身份验证）。
 * 凭据按客户（电池厂商，即护照登记在谁名下）分别保存：护照一律用其所属客户的服务账号提交；
 * 未指定客户时才沿用公司级通用设置（兼容早期的一套配置）。护照访问地址对所有客户通用。
 */
const crypto = require('crypto');
const db = require('./db');
const util = require('./util');

// 版本标记：每次改代码升一位，用来确认线上已经换成新版本
const BUILD = '2026-12-10.3';

const ENVS = {
  acc: {
    key: 'acc', label: '测试环境 (Acceptance)',
    registry: 'https://registry.acc.product-passport.ec.europa.eu',
    issuer: 'https://auth.acc.product-passport.ec.europa.eu',
    tokenUrl: 'https://auth.acc.product-passport.ec.europa.eu/oauth2/token',
    resource: 'https://auth.acc.product-passport.ec.europa.eu/resources/dpp/registry'
  },
  prod: {
    key: 'prod', label: '正式环境 (Production)',
    registry: 'https://registry.product-passport.ec.europa.eu',
    issuer: 'https://auth.product-passport.ec.europa.eu',
    tokenUrl: 'https://auth.product-passport.ec.europa.eu/oauth2/token',
    resource: 'https://auth.product-passport.ec.europa.eu/resources/dpp/registry'
  }
};
const COLL = 'dppRegistryConfigs';
const ALG_BY_CURVE = { 'P-256': 'ES256', prime256v1: 'ES256', 'P-384': 'ES384', secp384r1: 'ES384', 'P-521': 'ES512', secp521r1: 'ES512' };
const HASH_BY_ALG = { ES256: 'sha256', ES384: 'sha384', ES512: 'sha512' };
const tokenCache = {};

// 取配置记录：customerId 为空表示公司级通用设置（护照访问地址、早期的单套配置）
function recOf(companyId, customerId) {
  const cid = customerId || '';
  return db.list(COLL).find((x) => x.companyId === companyId && (x.customerId || '') === cid) || null;
}
function ensureRec(companyId, customerId) {
  const cid = customerId || '';
  let rec = recOf(companyId, cid);
  if (!rec) {
    rec = { id: (companyId || 'default') + (cid ? '__' + cid : ''), companyId: companyId || null, customerId: cid || null, createdAt: util.nowISO() };
    db.coll(COLL).push(rec);
  }
  return rec;
}
function b64url(s) { return Buffer.from(s).toString('base64url'); }

// 登记人名称（registrantIdentity）：官方定义为「登记这本护照并对它负责的经营者的名称」。
// 护照用客户的服务账号提交、登记在该客户名下，所以客户没有单独填写时，就用该客户的名称。
function registrantName(customerId) {
  return String((db.get('customers', customerId) || {}).name || '').trim();
}

// 生效的连接配置。指定客户时，服务账号凭据只取该客户自己的，不回退到公司级或其他客户的账号，
// 避免把护照登记到别的经营者名下；环境变量只对未指定客户的情形生效。
function effective(companyId, customerId) {
  const scoped = !!customerId;
  const r = recOf(companyId, customerId) || {};
  const base = scoped ? (recOf(companyId, '') || {}) : {};
  // 客户没有自己选择登记环境时默认测试环境，不沿用公司级的旧设置，避免未经确认就提交到正式环境
  const envKey = (scoped ? '' : process.env.DPP_REGISTRY_ENV) || r.env || (scoped ? '' : base.env) || 'acc';
  let env = ENVS[envKey] || ENVS.acc;
  // 仅用于本地联调：把测试环境指向模拟登记册（线上不设置该变量）
  if (process.env.DPP_REGISTRY_MOCK && env.key === 'acc') {
    const mk = process.env.DPP_REGISTRY_MOCK.replace(/\/+$/, '');
    env = Object.assign({}, env, { registry: mk, issuer: mk + '/oauth2', tokenUrl: mk + '/oauth2/token', resource: mk + '/resources/dpp/registry' });
  }
  return {
    env: env.key, envLabel: env.label,
    clientId: (scoped ? '' : process.env.DPP_SA_CLIENT_ID) || r.clientId || '',
    kid: (scoped ? '' : process.env.DPP_SA_KID) || r.kid || '',
    privateKey: ((scoped ? '' : process.env.DPP_SA_PRIVATE_KEY) || '').replace(/\\n/g, '\n') || r.privateKey || '',
    alg: r.alg || '',
    registrantIdentity: ((scoped ? '' : process.env.DPP_REGISTRANT_ID) || r.registrantIdentity || '').trim() || (scoped ? registrantName(customerId) : ''),
    publicBaseUrl: process.env.DPP_PUBLIC_BASE_URL || r.publicBaseUrl || base.publicBaseUrl || '',
    registry: env.registry, issuer: env.issuer, tokenUrl: env.tokenUrl, resource: env.resource
  };
}

function complete(cfg) {
  return !!(cfg.clientId && cfg.kid && cfg.privateKey && /^https?:\/\//.test(cfg.publicBaseUrl || ''));
}

// 后台展示用（私钥不回传；公钥由已保存的私钥推导，便于随时复制）
function view(companyId, customerId) {
  const cfg = effective(companyId, customerId);
  const scoped = !!customerId;
  const fromEnv = !scoped && !!(process.env.DPP_SA_CLIENT_ID || process.env.DPP_SA_PRIVATE_KEY);
  let publicPem = '';
  if (cfg.privateKey) {
    try { publicPem = crypto.createPublicKey(cfg.privateKey).export({ type: 'spki', format: 'pem' }); } catch (e) { publicPem = ''; }
  }
  return {
    build: BUILD, customerId: customerId || '', configured: !!recOf(companyId, customerId),
    env: cfg.env, envLabel: cfg.envLabel, envs: Object.values(ENVS).map((e) => ({ key: e.key, label: e.label })),
    clientId: cfg.clientId, kid: cfg.kid, alg: cfg.alg, registrantIdentity: cfg.registrantIdentity, publicBaseUrl: cfg.publicBaseUrl,
    publicPem: publicPem, hasPrivateKey: !!cfg.privateKey, fromEnv, complete: complete(cfg),
    // 可提交登记：连接信息齐全，且已填登记人标识
    ready: complete(cfg) && !!cfg.registrantIdentity,
    registry: cfg.registry, issuer: cfg.issuer
  };
}

// 各客户的登记配置状态（「登记设置」选择客户时显示）
function customerStatuses(companyId) {
  return db.list('customers')
    .filter((c) => c.companyId === companyId)
    .map((c) => {
      const r = recOf(companyId, c.id) || {};
      const cfg = effective(companyId, c.id);
      return { customerId: c.id, name: c.name, configured: !!r.clientId || !!r.privateKey || r.env != null, complete: complete(cfg), ready: complete(cfg) && !!cfg.registrantIdentity, env: cfg.env, clientId: cfg.clientId, kid: cfg.kid };
    });
}

// 保存连接设置（customerId 为空＝公司级通用设置）
async function save(companyId, customerId, body) {
  const b = body || {};
  const cid = customerId || '';
  const rec = ensureRec(companyId, cid);
  if (b.env && ENVS[b.env]) rec.env = b.env;
  for (const k of ['clientId', 'kid', 'registrantIdentity']) if (b[k] !== undefined) rec[k] = String(b[k]).trim();
  if (b.publicBaseUrl !== undefined) {
    const url = String(b.publicBaseUrl).trim();
    if (url && !/^https?:\/\/.+\..+/.test(url)) throw new Error('护照访问地址格式不对，应形如 https://你的域名');
    rec.publicBaseUrl = url.replace(/\/+$/, '');
    // 护照访问地址对所有客户通用：同步到公司级设置
    if (cid) {
      const base = ensureRec(companyId, '');
      base.publicBaseUrl = rec.publicBaseUrl;
      base.updatedAt = util.nowISO();
    }
  }
  if (b.clearPrivateKey) { rec.privateKey = ''; rec.alg = ''; }
  if (b.privateKey) {
    const pem = String(b.privateKey).replace(/\r\n/g, '\n');
    let key;
    try { key = crypto.createPrivateKey(pem); } catch (e) { throw new Error('私钥格式无法识别，请粘贴 PEM 格式的 EC 私钥（-----BEGIN PRIVATE KEY-----）'); }
    const curve = key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails ? key.asymmetricKeyDetails.namedCurve : '';
    const alg = ALG_BY_CURVE[curve];
    if (!alg) throw new Error('登记册仅支持 P-256 / P-384 / P-521 椭圆曲线私钥，当前私钥为 ' + (curve || key.asymmetricKeyType));
    if (b.alg && b.alg !== alg) throw new Error('签名算法与私钥曲线不匹配（私钥对应 ' + alg + '）');
    rec.privateKey = pem;
    rec.alg = alg;
  }
  rec.updatedAt = util.nowISO();
  for (const k of Object.keys(tokenCache)) if (k.startsWith(rec.clientId + '|')) delete tokenCache[k];
  await db.persist([COLL]);
  return view(companyId, cid);
}

function fetchJson(url, opts, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 30000);
  return fetch(url, Object.assign({}, opts, { signal: ctrl.signal })).then(async (r) => {
    const raw = await r.text();
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch (e) { body = { message: raw.slice(0, 300) }; }
    return { status: r.status, body, headers: r.headers };
  }).finally(() => clearTimeout(timer));
}

function friendly(err) {
  const e = err || {};
  const status = e.status;
  if (status === 401) return '登记册拒绝了服务账号凭据（invalid_client）：请检查 Client ID、kid 与私钥是否属于同一服务账号';
  if (status === 403) return '机构尚未在登记册完成验证，或该服务账号没有登记权限';
  if (status === 404) return '登记册找不到该记录（任务编号无效或已过期）';
  if (status === 409) return '重复或冲突的提交：该产品可能已提交过登记';
  if (status === 413) return '提交内容超过登记册大小上限（10 MB）';
  if (status === 422) return '登记册读取护照数据后校验未通过：' + (e.subCode || e.code || '') + ' ' + (e.message || '');
  if (status === 429) return '请求过于频繁，已触发登记册限流，请稍后再试';
  if (status >= 500) return '登记册服务暂时异常（' + status + '），请稍后用同一个提交重试';
  return e.message || '登记册请求失败';
}

function toError(r) {
  const b = r.body || {};
  const err = new Error(friendly({ status: r.status, code: b.code, subCode: b.subCode, message: b.message }));
  err.status = r.status; err.code = b.code; err.subCode = b.subCode; err.correlationId = b.correlationId; err.isRegistry = true;
  return err;
}

// 服务账号断言（private_key_jwt）：每次请求生成新的短时 JWT
function clientAssertion(cfg) {
  const iat = Math.floor(Date.now() / 1000);
  const header = { typ: 'client-authentication+jwt', alg: cfg.alg, kid: cfg.kid };
  const claims = { iss: cfg.clientId, sub: cfg.clientId, aud: cfg.issuer, iat, exp: iat + 120, jti: crypto.randomUUID() };
  const input = b64url(JSON.stringify(header)) + '.' + b64url(JSON.stringify(claims));
  const sig = crypto.sign(HASH_BY_ALG[cfg.alg], Buffer.from(input), { key: cfg.privateKey, dsaEncoding: 'ieee-p1363' });
  return input + '.' + b64url(sig);
}

async function accessToken(cfg) {
  const cached = tokenCache[cfg.clientId + '|' + cfg.env];
  if (cached && cached.exp - Date.now() > 60000) return cached.token;
  const form = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: cfg.clientId,
    client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
    client_assertion: clientAssertion(cfg),
    resource: cfg.resource
  });
  const r = await fetchJson(cfg.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: form.toString() });
  if (r.status >= 400) {
    const b = r.body || {};
    const err = new Error('获取访问令牌失败（HTTP ' + r.status + (b.error ? '，' + b.error : '') + '）：' + (b.error_description || friendly({ status: r.status })));
    err.status = r.status; err.isRegistry = true;
    throw err;
  }
  const token = r.body && r.body.access_token;
  if (!token) throw new Error('登记册授权服务未返回访问令牌');
  tokenCache[cfg.clientId + '|' + cfg.env] = { token, exp: Date.now() + Math.min(Number(r.body.expires_in) || 900, 900) * 1000 };
  return token;
}

async function apiCall(cfg, method, path, opt) {
  const o = opt || {};
  const token = await accessToken(cfg);
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/json', 'X-Correlation-Id': 'corr_' + crypto.randomBytes(6).toString('hex') };
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  if (o.idempotencyKey) headers['Idempotency-Key'] = o.idempotencyKey;
  const r = await fetchJson(cfg.registry + '/api/v1' + path, { method, headers, body: o.body !== undefined ? JSON.stringify(o.body) : undefined });
  if (r.status >= 400) throw toError(r);
  return r.body;
}

// 提交前检查该客户的连接配置是否齐全
function prepare(companyId, customerId) {
  const cfg = effective(companyId, customerId);
  if (!complete(cfg)) {
    const miss = [];
    if (!cfg.clientId) miss.push('Client ID');
    if (!cfg.kid) miss.push('Key ID (kid)');
    if (!cfg.privateKey) miss.push('私钥');
    if (!/^https?:\/\//.test(cfg.publicBaseUrl || '')) miss.push('护照访问地址（https 开头）');
    const e = new Error('欧盟登记设置未完成，缺少：' + miss.join('、') + '。请在「登记设置」中为该客户填写。');
    e.code = 'CONFIG_INCOMPLETE'; e.missing = miss;
    throw e;
  }
  if (!cfg.alg) {
    // 仅通过环境变量配置时，按私钥曲线推断签名算法
    const curve = crypto.createPrivateKey(cfg.privateKey).asymmetricKeyDetails.namedCurve;
    cfg.alg = ALG_BY_CURVE[curve];
    if (!cfg.alg) throw new Error('私钥曲线不受登记册支持（需 P-256 / P-384 / P-521）');
  }
  return cfg;
}

// 连接测试：取令牌 + 读取产品组（同时验证机构是否具备登记资格）
async function testConnection(companyId, customerId) {
  const cfg = prepare(companyId, customerId);
  try {
    const groups = await apiCall(cfg, 'GET', '/dpp/product-groups');
    const list = Array.isArray(groups) ? groups : (groups && groups.content) || [];
    return { ok: true, env: cfg.env, registry: cfg.registry, groups: list };
  } catch (e) { return { ok: false, env: cfg.env, registry: cfg.registry, message: e.message, status: e.status || null, correlationId: e.correlationId || null }; }
}

// 登记前核对产品子组代码（登记册要求使用其返回的参考数据）
async function resolveSubGroup(cfg, wanted) {
  const groups = await apiCall(cfg, 'GET', '/dpp/product-groups');
  const list = Array.isArray(groups) ? groups : (groups && groups.content) || [];
  const bat = list.find((g) => g.code === 'BATTERIES');
  const subs = (bat && bat.productSubGroups) || [];
  const codes = subs.map((s) => s.code);
  const hit = codes.find((c) => c === wanted) || codes.find((c) => c.toUpperCase() === wanted.toUpperCase())
    || codes.find((c) => wanted.toUpperCase().startsWith(c.toUpperCase())) || codes.find((c) => c.toUpperCase().startsWith(wanted.toUpperCase()));
  if (!hit) throw new Error('登记册当前支持的产品子组为：' + (codes.join('、') || '（未返回）') + '，无法登记类别「' + wanted + '」');
  return hit;
}

// 提交登记：1–100 个条目，同一子组；登记册原子处理（任一不合格则全部不登记）
async function submit(companyId, customerId, items, subGroup) {
  const cfg = prepare(companyId, customerId);
  const code = await resolveSubGroup(cfg, subGroup);
  const idem = 'rs_' + cfg.env + '_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex');
  const ack = await apiCall(cfg, 'POST', '/dpp/submission', {
    body: { productGroup: 'BATTERIES', productSubGroup: code, submissionItems: items },
    idempotencyKey: idem
  });
  return Object.assign({ idempotencyKey: idem, subGroup: code, count: items.length }, ack);
}

// 任务状态与结果（必须用提交该任务的客户账号查询）
async function task(companyId, customerId, taskId) {
  const cfg = prepare(companyId, customerId);
  return apiCall(cfg, 'GET', '/tasks/' + encodeURIComponent(taskId) + '?extended=true');
}
async function taskItems(companyId, customerId, taskId, page) {
  const cfg = prepare(companyId, customerId);
  return apiCall(cfg, 'GET', '/tasks/' + encodeURIComponent(taskId) + '/items?page=' + (page || 0) + '&size=100');
}

// 把登记册任务结果整理成系统内的登记记录
function summarize(ack, detail) {
  const out = {
    taskId: ack.taskId || (detail && detail.taskId) || '',
    submissionId: ack.submissionRequestId || '',
    submittedAt: ack.submittedAt || '',
    correlationId: ack.correlationId || '',
    idempotencyKey: ack.idempotencyKey || '',
    subGroup: ack.subGroup || '',
    status: 'PENDING', outcome: '', outcomeMessage: '', code: '',
    submitted: 0, compliant: 0, nonCompliant: 0, items: [], checkedAt: ''
  };
  const d = detail || ack.detail;
  if (d) {
    out.status = d.status || out.status;
    // 登记册返回：outcome.outcomeResult（SUCCEEDED / FAILED）与 outcome.outcomeMessage（{code, message}）
    const om = d.outcome && d.outcome.outcomeMessage;
    out.outcome = (d.outcome && d.outcome.outcomeResult) || '';
    out.code = (om && om.code) || '';
    out.outcomeMessage = (om && om.message) || '';
    const p = (d.specificTaskData && d.specificTaskData.processingInfo) || {};
    out.submitted = p.submittedItems != null ? p.submittedItems : out.submitted;
    out.compliant = p.compliantItems != null ? p.compliantItems : out.compliant;
    out.nonCompliant = p.nonCompliantItems != null ? p.nonCompliantItems : out.nonCompliant;
    out.submissionId = (d.specificTaskData && d.specificTaskData.submissionRequestId) || out.submissionId;
    out.checkedAt = util.nowISO();
  }
  return out;
}

function itemEvidence(page) {
  const list = (page && (page.content || page.items)) || (Array.isArray(page) ? page : []);
  return list.map((x) => {
    const sd = x.specificTaskItemData || {};
    const idx = Number(x.taskItemIndex);
    return {
      index: Number.isFinite(idx) ? idx : null,
      upi: sd.uniqueProductIdentifier || '',
      code: (x.outcomeMessage && x.outcomeMessage.code) || x.code || sd.code || '',
      message: (x.outcomeMessage && x.outcomeMessage.message) || x.message || '',
      outcome: (x.outcome && x.outcome.outcomeResult) || x.outcomeResult || '',
      details: x.outcomeDetails || sd.outcomeDetails || []
    };
  });
}

module.exports = { ENVS, view, effective, complete, save, customerStatuses, testConnection, submit, task, taskItems, summarize, itemEvidence, prepare };
