'use strict';
const db = require('./db');
const auth = require('./auth');
const util = require('./util');

// ===== 渠道市场大厅：跨公司可见的「供给 / 需求」与对接记录 =====
const CATEGORIES = ['电池检测', '化学品检测', '安规认证', 'EMC测试', '运输鉴定', '环境可靠性', '体系认证', '设备耗材', '软件系统', '其他'];
const OFFER_STATUS = { active: ['已上架', 'green'], offline: ['已下架', 'gray'] };
const NEED_STATUS = { open: ['进行中', 'blue'], closed: ['已关闭', 'gray'] };
const LEAD_STATUS = { pending: ['待处理', 'orange'], accepted: ['已接受', 'green'], rejected: ['已婉拒', 'gray'], done: ['已完成', 'blue'] };
const COL = { offer: 'marketOffers', need: 'marketNeeds' };

function companyName(id) { const c = db.get('companies', id); return c ? c.name : ''; }
function pick(rec, keys) { const o = {}; for (const k of keys) o[k] = rec[k] == null ? '' : rec[k]; return o; }

function normOffer(b) {
  return {
    title: String(b.title || '').trim(), category: String(b.category || '').trim(), region: String(b.region || '').trim(),
    price: b.price === '' || b.price == null ? null : Number(b.price), unit: String(b.unit || '份').trim(),
    cycleDays: b.cycleDays === '' || b.cycleDays == null ? null : Number(b.cycleDays),
    contactName: String(b.contactName || '').trim(), contactPhone: String(b.contactPhone || '').trim(),
    desc: String(b.desc || '').trim()
  };
}
function normNeed(b) {
  return {
    title: String(b.title || '').trim(), category: String(b.category || '').trim(), quantity: String(b.quantity || '').trim(),
    budget: String(b.budget || '').trim(), deadline: String(b.deadline || '').trim(),
    contactName: String(b.contactName || '').trim(), contactPhone: String(b.contactPhone || '').trim(),
    desc: String(b.desc || '').trim()
  };
}

async function handle(ctx, res, h) {
  const { match, log } = h;
  const p = ctx.path, m = ctx.method, user = ctx.user;
  if (p !== '/market' && !p.startsWith('/market/')) return;
  const mine = (rec) => !!user.companyId && rec.companyId === user.companyId;
  const canWrite = () => !!user.companyId && auth.hasPerm(user, 'sales');
  const needWrite = () => { if (!canWrite()) { util.fail(res, '平台管理员没有所属公司，或当前角色没有「销售」权限，不能在市场发布信息', 200, 403); return false; } return true; };

  if (m === 'GET' && p === '/market/categories') return util.ok(res, CATEGORIES);

  if (m === 'GET' && p === '/market/overview') {
    const offers = db.list('marketOffers'), needs = db.list('marketNeeds'), leads = db.list('marketLeads');
    return util.ok(res, {
      offers: offers.filter((x) => mine(x) || x.status === 'active').length,
      needs: needs.filter((x) => mine(x) || x.status === 'open').length,
      myOffers: offers.filter(mine).length, myNeeds: needs.filter(mine).length,
      receivedPending: leads.filter((x) => user.companyId && x.targetCompanyId === user.companyId && x.status === 'pending').length,
      sent: leads.filter((x) => user.companyId && x.companyId === user.companyId).length,
      categories: CATEGORIES
    });
  }

  // ---- 供给 / 需求：列表、新增、详情、修改、上下架、删除 ----
  for (const kind of ['offer', 'need']) {
    const col = COL[kind];
    const plural = kind === 'offer' ? 'offers' : 'needs';
    if (m === 'GET' && p === '/market/' + plural) {
      let arr = db.list(col).filter((x) => mine(x) || x.status === 'active' || x.status === 'open');
      if (ctx.query.mine === '1') arr = arr.filter(mine);
      const cat = String(ctx.query.category || '');
      if (cat) arr = arr.filter((x) => x.category === cat);
      const q = String(ctx.query.q || '').trim().toLowerCase();
      if (q) arr = arr.filter((x) => ['title', 'companyName', 'region', 'desc'].some((k) => String(x[k] || '').toLowerCase().includes(q)));
      arr.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return util.ok(res, { list: arr, total: arr.length });
    }
    let mp = match('/market/' + plural + '/:id', p);
    if (mp && m === 'GET') {
      const rec = db.get(col, mp.id);
      if (!rec || (!mine(rec) && rec.status !== 'active' && rec.status !== 'open')) return util.fail(res, '信息不存在或已下架', 200, 404);
      return util.ok(res, rec);
    }
    if (m === 'POST' && p === '/market/' + plural) {
      if (!needWrite()) return;
      const rec = Object.assign(
        { id: util.uid(kind === 'offer' ? 'mko' : 'mkn'), companyId: user.companyId, companyName: companyName(user.companyId) },
        kind === 'offer' ? normOffer(ctx.body || {}) : normNeed(ctx.body || {}),
        { status: kind === 'offer' ? 'active' : 'open', createdAt: util.nowISO(), updatedAt: util.nowISO() }
      );
      if (!rec.title) return util.fail(res, '请填写标题');
      if (!rec.category) return util.fail(res, '请选择类别');
      if (!rec.contactName) return util.fail(res, '请填写联系人');
      db.coll(col).push(rec);
      await db.persist([col]);
      log(ctx, 'create', (kind === 'offer' ? '市场供给：' : '市场需求：') + rec.title);
      return util.ok(res, rec);
    }
    if (mp && m === 'PUT') {
      const rec = db.get(col, mp.id);
      if (!rec) return util.fail(res, '信息不存在');
      if (!mine(rec)) return util.fail(res, '只能修改本公司发布的信息', 200, 403);
      const data = kind === 'offer' ? normOffer(ctx.body || {}) : normNeed(ctx.body || {});
      // 只更新本次提交的字段，未提交的字段保持原值
      for (const k of Object.keys(data)) if (k in (ctx.body || {})) rec[k] = data[k];
      rec.companyName = companyName(rec.companyId); rec.updatedAt = util.nowISO();
      await db.persist([col]);
      log(ctx, 'update', (kind === 'offer' ? '市场供给：' : '市场需求：') + rec.title);
      return util.ok(res, rec);
    }
    const ms = match('/market/' + plural + '/:id/status', p);
    if (ms && m === 'POST') {
      const rec = db.get(col, ms.id);
      if (!rec) return util.fail(res, '信息不存在');
      // 本公司可上下架自己的信息；平台管理员可对所有信息做上下架（内容管理）
      if (!mine(rec) && !user.isSuperAdmin) return util.fail(res, '无权操作', 200, 403);
      const next = String((ctx.body || {}).status || '');
      const allowed = kind === 'offer' ? ['active', 'offline'] : ['open', 'closed'];
      if (!allowed.includes(next)) return util.fail(res, '状态有误');
      rec.status = next; rec.updatedAt = util.nowISO();
      await db.persist([col]);
      log(ctx, 'status', (kind === 'offer' ? '市场供给 ' : '市场需求 ') + rec.title + ' → ' + next);
      return util.ok(res, rec);
    }
    if (mp && m === 'DELETE') {
      const rec = db.get(col, mp.id);
      if (!rec) return util.fail(res, '信息不存在');
      if (!mine(rec) && !user.isSuperAdmin) return util.fail(res, '无权操作', 200, 403);
      db.coll(col).splice(db.coll(col).indexOf(rec), 1);
      await db.persist([col]);
      log(ctx, 'delete', (kind === 'offer' ? '市场供给：' : '市场需求：') + rec.title);
      return util.ok(res, { id: rec.id });
    }
  }

  // ---- 对接记录 ----
  if (m === 'GET' && p === '/market/leads') {
    let arr = db.list('marketLeads');
    const dir = String(ctx.query.dir || 'received');
    if (!user.isSuperAdmin) {
      arr = dir === 'sent'
        ? arr.filter((x) => user.companyId && x.companyId === user.companyId)
        : arr.filter((x) => user.companyId && x.targetCompanyId === user.companyId);
    }
    arr.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
    return util.ok(res, { list: arr, total: arr.length });
  }
  if (m === 'POST' && p === '/market/leads') {
    if (!needWrite()) return;
    const b = ctx.body || {};
    const refType = b.refType === 'need' ? 'need' : (b.refType === 'offer' ? 'offer' : '');
    if (!refType || !b.refId) return util.fail(res, '缺少对接对象');
    const ref = db.get(COL[refType], b.refId);
    if (!ref) return util.fail(res, '对接的信息不存在，可能已被删除');
    if (ref.companyId === user.companyId) return util.fail(res, '不能对接自己发布的信息');
    if (ref.status !== 'active' && ref.status !== 'open') return util.fail(res, '该信息已下架或关闭，不能对接');
    const dup = db.list('marketLeads').find((x) => x.companyId === user.companyId && x.refId === ref.id && x.status === 'pending');
    if (dup) return util.fail(res, '已提交过对接申请，对方处理前请勿重复提交');
    const rec = {
      id: util.uid('mkl'), companyId: user.companyId, companyName: companyName(user.companyId),
      targetCompanyId: ref.companyId, targetCompanyName: companyName(ref.companyId),
      refType, refId: ref.id, refTitle: ref.title,
      message: String(b.message || '').slice(0, 1000).trim(),
      contactName: String(b.contactName || user.name || '').slice(0, 60).trim(),
      contactPhone: String(b.contactPhone || user.mobile || '').slice(0, 40).trim(),
      status: 'pending', createdAt: util.nowISO(), updatedAt: util.nowISO()
    };
    if (!rec.contactPhone) return util.fail(res, '请填写联系电话，方便对方联系');
    db.coll('marketLeads').push(rec);
    await db.persist(['marketLeads']);
    log(ctx, 'create', '市场对接：' + rec.targetCompanyName + '「' + rec.refTitle + '」');
    return util.ok(res, rec);
  }
  const ml = match('/market/leads/:id/status', p);
  if (ml && m === 'POST') {
    const rec = db.get('marketLeads', ml.id);
    if (!rec) return util.fail(res, '对接记录不存在');
    const next = String((ctx.body || {}).status || '');
    // 接收方：待处理 → 接受 / 婉拒，已接受 → 完成；发起方只能撤销自己的待处理申请
    const isReceiver = user.companyId && rec.targetCompanyId === user.companyId;
    const isSender = user.companyId && rec.companyId === user.companyId;
    if (!isReceiver && !isSender && !user.isSuperAdmin) return util.fail(res, '无权操作', 200, 403);
    const flow = isReceiver
      ? { pending: ['accepted', 'rejected'], accepted: ['done'] }
      : (isSender ? { pending: ['rejected'] } : { pending: ['accepted', 'rejected'], accepted: ['done'] });
    if (!(flow[rec.status] || []).includes(next)) return util.fail(res, '当前状态不能执行该操作');
    rec.status = next; rec.updatedAt = util.nowISO();
    if (isSender && next === 'rejected') rec.withdrawn = true;
    await db.persist(['marketLeads']);
    log(ctx, 'status', '市场对接「' + rec.refTitle + '」→ ' + (isSender && next === 'rejected' ? '已撤销' : (LEAD_STATUS[next] || [next])[0]));
    return util.ok(res, rec);
  }

  return util.fail(res, '接口不存在: ' + m + ' ' + p, 200, 404);
}

// 首次启动且市场为空时，放入几条标注「示例」的信息，便于查看大厅效果
function seedSamples() {
  if (db.list('marketOffers').length || db.list('marketNeeds').length) return false;
  const host = db.list('companies').find((c) => c.code === 'DEMO2' || /示例/.test(c.name || ''));
  if (!host) return false;
  const now = util.nowISO();
  const base = { companyId: host.id, companyName: host.name, contactName: host.contactName || '', contactPhone: host.contactPhone || '', createdAt: now, updatedAt: now };
  db.coll('marketOffers').push(
    Object.assign({}, base, { id: util.uid('mko'), status: 'active', title: '（示例）UN38.3 运输测试 分包能力', category: '电池检测', region: '深圳', price: 4500, unit: '份', cycleDays: 5, desc: '承接锂电池 UN38.3 T1–T8 全项测试分包，可出具测试数据与原始记录，支持加急。' }),
    Object.assign({}, base, { id: util.uid('mko'), status: 'active', title: '（示例）MSDS 多语种编制', category: '化学品检测', region: '深圳', price: 600, unit: '份', cycleDays: 2, desc: '按 GHS / REACH Annex II 编制，提供中、英、德、法等语种版本。' }),
    Object.assign({}, base, { id: util.uid('mko'), status: 'active', title: '（示例）电池挤压试验机 租用', category: '设备耗材', region: '东莞', price: 800, unit: '天', cycleDays: null, desc: '电池挤压/针刺试验设备按天租用，含操作人员，需提前 3 天预约。' })
  );
  db.coll('marketNeeds').push(
    Object.assign({}, base, { id: util.uid('mkn'), status: 'open', title: '（示例）寻求 CB 认证安规测试合作', category: '安规认证', quantity: '约 20 份/月', budget: '面议', deadline: '长期', desc: '寻找有 CBTL 资质的实验室长期合作，IEC 62368、IEC 60335 类产品。' }),
    Object.assign({}, base, { id: util.uid('mkn'), status: 'open', title: '（示例）寻求 IEC 62133 分包实验室', category: '电池检测', quantity: '约 10 份/月', budget: '按份结算', deadline: '2027-03-31', desc: '便携式锂电池 IEC 62133-2 全项，需要 CNAS 报告。' })
  );
  db.persist(['marketOffers', 'marketNeeds']).catch(() => {});
  return true;
}

module.exports = { handle, seedSamples, CATEGORIES, OFFER_STATUS, NEED_STATUS, LEAD_STATUS };
