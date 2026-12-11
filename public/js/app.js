'use strict';

/* ============ 全局工具 ============ */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toast(msg, type) {
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'error' ? ' error' : '');
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}
function fmtDate(iso) {
  if (!iso) return '-';
  return String(iso).replace('T', ' ').slice(0, 16);
}
function fmtDateD(iso) {
  return String(iso || '').slice(0, 10);
}

const STATUS = {
  active: ['启用', 'green'], inactive: ['停用', 'gray'],
  draft: ['草稿', 'gray'], pending: ['待审核', 'orange'], published: ['已签发', 'green'], void: ['已作废', 'red'],
  sent: ['已发送', 'blue'], accepted: ['已接受', 'green'], rejected: ['已驳回', 'red'], expired: ['已过期', 'gray'], archived: ['已归档', 'gray'],
  unassigned: ['待分配', 'orange'], in_progress: ['进行中', 'blue'], done: ['已完成', 'green'],
  paid: ['已收款', 'green'], unpaid: ['待收款', 'orange'], issued: ['已开票', 'blue'],
  received: ['已收样', 'blue'], testing: ['检测中', 'blue'],
  in_stock: ['在库', 'gray'], in_use: ['使用中', 'blue'], recycled: ['已回收', 'green'],
  high: ['高', 'red'], medium: ['中', 'orange'], low: ['低', 'gray'],
  standard: ['标准', 'blue'], expedited: ['加急', 'red']
};
function badge(v) {
  const s = STATUS[v] || [v || '-', 'gray'];
  return `<span class="badge ${s[1]}">${esc(s[0])}</span>`;
}

function hasPerm(p) {
  const u = API.user;
  if (!u) return false;
  if (u.isSuperAdmin) return true;
  const perms = u.permissions || [];
  return perms.includes('*') || perms.includes(p);
}

function go(hash) { if (hash.startsWith('list/')) window._q = ''; location.hash = '#/' + hash; }
function reload() { renderView(); }

/* ============ 实体配置 ============ */
const OPTS = {
  active: [['active', '启用'], ['inactive', '停用']],
  reportStatus: [['draft', '草稿'], ['pending', '待审核'], ['published', '已发布'], ['void', '已作废']],
  caseStatus: [['unassigned', '待分配'], ['in_progress', '进行中'], ['done', '已完成']],
  priority: [['high', '高'], ['medium', '中'], ['low', '低']],
  payStatus: [['unpaid', '待收款'], ['paid', '已收款']],
  batteryStatus: [['active', '启用'], ['inactive', '停用']]
};

const SCHEMAS = {
  customers: {
    title: '客户', api: 'customers', perm: 'sales',
    columns: [['name', '客户名称'], ['contact', '联系人'], ['phone', '电话'], ['status', '状态']],
    fields: [
      { k: 'name', label: '客户名称', type: 'text', req: true },
      { k: 'contact', label: '联系人', type: 'text' },
      { k: 'phone', label: '电话', type: 'text' },
      { label: '邮箱', type: 'text' },
      { k: 'qq', label: 'QQ 号（通知用）', type: 'text' },
      { k: 'wechatOpenId', label: '微信 OpenID（通知用）', type: 'text' },
      { k: 'address', label: '地址', type: 'text', full: true },
      { k: 'status', label: '状态', type: 'select', options: OPTS.active },
      { k: 'remark', label: '备注', type: 'textarea', full: true }
    ]
  },
  suppliers: {
    title: '供应商', api: 'suppliers', perm: 'finance',
    columns: [['name', '供应商名称'], ['contact', '联系人'], ['phone', '电话'], ['status', '状态']],
    fields: [
      { k: 'name', label: '供应商名称', type: 'text', req: true },
      { k: 'contact', label: '联系人', type: 'text' },
      { k: 'phone', label: '电话', type: 'text' },
      { k: 'email', label: '邮箱', type: 'text' },
      { k: 'bank', label: '开户行', type: 'text' },
      { k: 'account', label: '账号', type: 'text' },
      { k: 'status', label: '状态', type: 'select', options: OPTS.active },
      { k: 'remark', label: '备注', type: 'textarea', full: true }
    ]
  },
  products: {
    title: '检测产品', api: 'products', perm: 'engineering',
    columns: [['name', '产品名称'], ['model', '型号'], ['category', '类别'], ['spec', '规格']],
    fields: [
      { k: 'name', label: '产品名称', type: 'text', req: true },
      { k: 'model', label: '型号', type: 'text' },
      { k: 'category', label: '类别', type: 'text' },
      { k: 'spec', label: '规格', type: 'text' },
      { k: 'unit', label: '单位', type: 'text' },
      { k: 'remark', label: '备注', type: 'textarea', full: true }
    ]
  },
  cases: {
    title: '工程案件', api: 'cases', perm: 'engineering',
    columns: [['no', '案件编号'], ['title', '案件名称'], ['status', '状态'], ['priority', '优先级'], ['cycleDays', '周期(天)'], ['fee', '费用(元)'], ['deadline', '截止']],
    fields: [
      { k: 'title', label: '案件名称', type: 'text', req: true },
      { k: 'customerId', label: '客户', type: 'select', optionsFrom: 'customers' },
      { k: 'productId', label: '产品', type: 'select', optionsFrom: 'products' },
      { k: 'quotationId', label: '关联报价单', type: 'select', optionsFrom: 'quotations' },
      { k: 'assigneeId', label: '负责人', type: 'select', optionsFrom: 'users' },
      { k: 'status', label: '状态', type: 'select', options: OPTS.caseStatus },
      { k: 'priority', label: '优先级', type: 'select', options: OPTS.priority },
      { k: 'cycleDays', label: '检测周期（工作日）', type: 'number' },
      { k: 'fee', label: '案件费用（元）', type: 'number' },
      { k: 'deadline', label: '截止日期', type: 'date' },
      { k: 'remark', label: '备注', type: 'textarea', full: true }
    ],
    col: { deadline: fmtDateD, status: badge, priority: (v) => badge(v), fee: (v) => (v == null ? '-' : v), cycleDays: (v) => (v == null ? '-' : v) }
  },
  samples: {
    title: '样品资料', api: 'samples', perm: 'engineering',
    columns: [['no', '样品编号'], ['name', '样品名称'], ['status', '状态']],
    fields: [
      { k: 'name', label: '样品名称', type: 'text', req: true },
      { k: 'customerId', label: '客户', type: 'select', optionsFrom: 'customers' },
      { k: 'status', label: '状态', type: 'select', options: [['received', '已收样'], ['testing', '检测中'], ['done', '已完成']] },
      { k: 'remark', label: '备注', type: 'textarea', full: true }
    ],
    col: { status: badge }
  },
  quotations: {
    title: '报价单', api: 'quotations', perm: 'sales', customForm: true,
    columns: [['no', '单号'], ['customerId', '客户'], ['grandTotal', '合计(元)'], ['cycleDays', '标准周期'], ['deliveryDays', '交付(天)'], ['urgency', '加急'], ['validUntil', '有效期'], ['status', '状态']],
    fields: [],
    col: { customerId: (v) => esc(customerName(v)), grandTotal: (v) => (v == null ? '-' : v), cycleDays: (v) => (v ? v + ' 天' : '-'), deliveryDays: (v) => (v ? v + ' 天' : '-'), urgency: badge, validUntil: fmtDateD, status: badge }
  },
  contracts: {
    title: '销售合同', api: 'contracts', perm: 'sales',
    columns: [['no', '合同号'], ['totalAmount', '金额'], ['status', '状态']],
    fields: [
      { k: 'customerId', label: '客户', type: 'select', optionsFrom: 'customers', req: true },
      { k: 'quotationId', label: '关联报价单', type: 'select', optionsFrom: 'quotations' },
      { k: 'totalAmount', label: '金额（元）', type: 'number' },
      { k: 'status', label: '状态', type: 'select', options: [['active', '进行中'], ['done', '已完成'], ['void', '已作废']] },
      { k: 'remark', label: '备注', type: 'textarea', full: true }
    ],
    col: { status: badge }
  },
  payments: {
    title: '收款', api: 'payments', perm: 'finance',
    columns: [['no', '单号'], ['amount', '金额'], ['method', '方式'], ['status', '状态']],
    fields: [
      { k: 'customerId', label: '客户', type: 'select', optionsFrom: 'customers', req: true },
      { k: 'amount', label: '金额（元）', type: 'number' },
      { k: 'method', label: '收款方式', type: 'select', options: [['对公转账', '对公转账'], ['支付宝', '支付宝'], ['微信', '微信'], ['现金', '现金']] },
      { k: 'status', label: '状态', type: 'select', options: OPTS.payStatus },
      { k: 'remark', label: '备注', type: 'textarea', full: true }
    ],
    col: { status: badge }
  },
  payables: {
    title: '应付款', api: 'payables', perm: 'finance',
    columns: [['no', '单号'], ['amount', '金额'], ['status', '状态']],
    fields: [
      { k: 'supplierId', label: '供应商', type: 'select', optionsFrom: 'suppliers', req: true },
      { k: 'amount', label: '金额（元）', type: 'number' },
      { k: 'status', label: '状态', type: 'select', options: OPTS.payStatus },
      { k: 'remark', label: '备注', type: 'textarea', full: true }
    ],
    col: { status: badge }
  },
  invoices: {
    title: '发票', api: 'invoices', perm: 'finance',
    columns: [['no', '发票号'], ['type', '类型'], ['amount', '金额'], ['status', '状态']],
    fields: [
      { k: 'customerId', label: '客户', type: 'select', optionsFrom: 'customers' },
      { k: 'type', label: '类型', type: 'select', options: [['out', '销项'], ['in', '进项']] },
      { k: 'amount', label: '金额（元）', type: 'number' },
      { k: 'status', label: '状态', type: 'select', options: [['pending', '待开票'], ['issued', '已开票']] },
      { k: 'remark', label: '备注', type: 'textarea', full: true }
    ],
    col: { status: badge }
  },
  bankAccounts: {
    title: '银行账号', api: 'bankAccounts', perm: 'finance',
    columns: [['bank', '开户行'], ['account', '账号'], ['holder', '户名']],
    fields: [
      { k: 'bank', label: '开户行', type: 'text', req: true },
      { k: 'account', label: '账号', type: 'text' },
      { k: 'holder', label: '户名', type: 'text' },
      { k: 'remark', label: '备注', type: 'text' }
    ]
  },
  reports: {
    title: '检测报告', api: 'reports', perm: 'report', readonly: true,
    columns: [['no', '报告编号'], ['title', '标题'], ['typeId', '类型'], ['fee', '费用(元)'], ['cycleDays', '周期(天)'], ['dueDate', '应交日期'], ['status', '状态'], ['urgency', '加急']],
    fields: [],
    col: { status: badge, urgency: badge, typeId: (v) => esc(typeName(v)), fee: (v) => (v == null ? '-' : v), cycleDays: (v) => (v == null ? '-' : v) }
  },
  reportTypes: {
    title: '报告类型', api: 'reportTypes', perm: 'report',
    columns: [['code', '代码'], ['name', '类型名称'], ['category', '分类'], ['defaultFee', '标准费用'], ['defaultCycleDays', '标准周期(天)'], ['status', '状态']],
    fields: [
      { k: 'code', label: '代码', type: 'text', req: true },
      { k: 'name', label: '类型名称', type: 'text', req: true },
      { k: 'category', label: '分类', type: 'select', options: [['general', '通用'], ['battery', '电池'], ['safety', '安规'], ['emc', 'EMC'], ['chemical', '化学']] },
      { k: 'defaultFee', label: '标准费用（元）', type: 'number' },
      { k: 'defaultCycleDays', label: '标准周期（工作日）', type: 'number' },
      { k: 'expeditedFee', label: '加急费用（元）', type: 'number' },
      { k: 'expeditedCycleDays', label: '加急周期（工作日）', type: 'number' },
      { k: 'status', label: '状态', type: 'select', options: OPTS.active }
    ],
    col: { status: badge }
  },
  batteries: {
    title: '电池产品', api: 'batteries', perm: 'battery',
    columns: [['serial', '序列号'], ['gtin', 'GTIN'], ['batch', '批次'], ['cellModel', '电芯型号'], ['status', '状态']],
    fields: [
      { k: 'productId', label: '产品', type: 'select', optionsFrom: 'products' },
      { k: 'serial', label: '序列号', type: 'text', req: true },
      { k: 'gtin', label: 'GTIN-14', type: 'text' },
      { k: 'batch', label: '批次号', type: 'text' },
      { k: 'cellModel', label: '电芯型号', type: 'text' },
      { k: 'capacity', label: '容量(mAh)', type: 'number' },
      { k: 'voltage', label: '电压(V)', type: 'number' },
      { k: 'weightKg', label: '重量(kg)', type: 'number' },
      { k: 'category', label: '分类', type: 'select', options: [['portable', '便携式'], ['lmt', '轻型交通工具'], ['industrial', '工业'], ['ev', '电动车']] },
      { k: 'status', label: '状态', type: 'select', options: OPTS.batteryStatus }
    ],
    col: { status: badge }
  },
  batteryTemplates: {
    title: '二维码模板', api: 'batteryTemplates', perm: 'battery',
    columns: [['name', '模板名称'], ['type', '类型'], ['status', '状态']],
    fields: [
      { k: 'name', label: '模板名称', type: 'text', req: true },
      { k: 'type', label: '类型', type: 'select', options: [['passport', '电池护照'], ['label', '二维码标签']] },
      { k: 'status', label: '状态', type: 'select', options: OPTS.active }
    ],
    col: { status: badge }
  },
  batteryBatches: {
    title: '二维码批次', api: 'batteryBatches', perm: 'battery',
    columns: [['name', '批次名称'], ['serialStart', '起始序列号'], ['serialEnd', '结束序列号'], ['qty', '数量']],
    fields: [
      { k: 'name', label: '批次名称', type: 'text', req: true },
      { k: 'productId', label: '产品', type: 'select', optionsFrom: 'products' },
      { k: 'serialStart', label: '起始序列号', type: 'text' },
      { k: 'serialEnd', label: '结束序列号', type: 'text' },
      { k: 'qty', label: '数量', type: 'number' }
    ]
  },
  batteryLanguages: {
    title: '二维码语言', api: 'batteryLanguages', perm: 'battery',
    columns: [['code', '语言代码'], ['name', '语言名称'], ['enabled', '启用']],
    fields: [
      { k: 'code', label: '语言代码', type: 'text', req: true },
      { k: 'name', label: '语言名称', type: 'text', req: true },
      { k: 'enabled', label: '启用', type: 'select', options: [[true, '是'], [false, '否']] }
    ],
    col: { enabled: (v) => v ? '<span class="badge green">是</span>' : '<span class="badge gray">否</span>' }
  },
  serialRules: {
    title: '序列号规则', api: 'serialRules', perm: 'battery',
    columns: [['name', '规则名称'], ['prefix', '前缀'], ['format', '格式']],
    fields: [
      { k: 'name', label: '规则名称', type: 'text', req: true },
      { k: 'prefix', label: '前缀', type: 'text' },
      { k: 'format', label: '格式', type: 'text', full: true }
    ]
  },
  cells: {
    title: '电芯库', api: 'cells', perm: 'battery',
    columns: [['model', '电芯型号'], ['chemistry', '化学体系'], ['capacity', '容量'], ['voltage', '电压']],
    fields: [
      { k: 'model', label: '电芯型号', type: 'text', req: true },
      { k: 'chemistry', label: '化学体系', type: 'text' },
      { k: 'capacity', label: '容量(mAh)', type: 'number' },
      { k: 'voltage', label: '电压(V)', type: 'number' },
      { k: 'manufacturer', label: '制造商', type: 'text' },
      { k: 'remark', label: '备注', type: 'textarea', full: true }
    ]
  },
  numberConfigs: {
    title: '单号配置', api: 'numberConfigs', perm: 'setting',
    columns: [['bizType', '业务类型'], ['prefix', '前缀'], ['format', '格式'], ['nextValue', '下一序号']],
    fields: [
      { k: 'bizType', label: '业务类型', type: 'text', req: true },
      { k: 'prefix', label: '前缀', type: 'text' },
      { k: 'format', label: '格式', type: 'text', full: true },
      { k: 'nextValue', label: '下一序号', type: 'number' }
    ]
  },
  processConfigs: {
    title: '报告流程配置', api: 'processConfigs', perm: 'setting',
    columns: [['name', '流程名称'], ['typeId', '报告类型'], ['steps', '步骤']],
    fields: [
      { k: 'name', label: '流程名称', type: 'text', req: true },
      { k: 'typeId', label: '报告类型', type: 'select', optionsFrom: 'reportTypes' },
      { k: 'steps', label: '步骤（用逗号分隔）', type: 'textarea', full: true }
    ],
    col: { steps: (v) => esc((v || []).join(' → ')) }
  },
  departments: {
    title: '部门', api: 'departments', perm: 'setting',
    columns: [['name', '部门名称']],
    fields: [{ k: 'name', label: '部门名称', type: 'text', req: true }]
  },
  roles: {
    title: '角色', api: 'roles', perm: 'setting',
    columns: [['name', '角色名称'], ['key', '标识'], ['permissions', '权限']],
    fields: [
      { k: 'name', label: '角色名称', type: 'text', req: true },
      { k: 'key', label: '标识', type: 'text' },
      { k: 'permissions', label: '权限（* 或逗号分隔：engineering,report,battery,sales,finance,setting）', type: 'text', full: true }
    ],
    col: { permissions: (v) => esc((v || []).join(',')) }
  },
  users: {
    title: '人员', api: 'users', perm: 'setting',
    columns: [['username', '账号'], ['name', '姓名'], ['mobile', '手机号'], ['roleId', '角色'], ['status', '状态']],
    fields: [
      { k: 'username', label: '账号', type: 'text', req: true },
      { k: 'name', label: '姓名', type: 'text' },
      { k: 'mobile', label: '手机号', type: 'text' },
      { k: 'email', label: '邮箱', type: 'text' },
      { k: 'roleId', label: '角色', type: 'select', optionsFrom: 'roles' },
      { k: 'password', label: '密码（新建时必填）', type: 'password' },
      { k: 'status', label: '状态', type: 'select', options: OPTS.active }
    ],
    col: { status: badge, roleId: (v) => esc(roleName(v)) }
  },
  dicts: {
    title: '数据字典', api: 'dicts', perm: 'setting',
    columns: [['type', '类型'], ['label', '标签'], ['value', '值']],
    fields: [
      { k: 'type', label: '类型', type: 'text', req: true },
      { k: 'label', label: '标签', type: 'text', req: true },
      { k: 'value', label: '值', type: 'text', req: true },
      { k: 'sort', label: '排序', type: 'number' }
    ]
  },
  auditLogs: {
    title: '操作日志', api: 'auditLogs', perm: 'setting', readonly: true,
    columns: [['action', '操作'], ['detail', '详情'], ['userId', '操作人'], ['ip', 'IP'], ['createdAt', '时间']],
    fields: [],
    col: { createdAt: fmtDate, userId: (v) => esc(userName(v)) }
  },
  companies: {
    title: '公司', api: 'companies', perm: '*', super: true,
    columns: [['name', '公司名称'], ['code', '代码'], ['contactName', '联系人'], ['contactPhone', '电话'], ['status', '状态']],
    fields: [
      { k: 'name', label: '公司名称', type: 'text', req: true },
      { k: 'code', label: '代码', type: 'text' },
      { k: 'contactName', label: '联系人', type: 'text' },
      { k: 'contactPhone', label: '电话', type: 'text' },
      { k: 'address', label: '地址', type: 'text', full: true },
      { k: 'status', label: '状态', type: 'select', options: OPTS.active }
    ],
    col: { status: badge }
  },
  reportTemplates: {
    title: '平台报告模板', api: 'reportTemplates', perm: '*', super: true,
    columns: [['name', '模板名称'], ['scope', '范围'], ['status', '状态']],
    fields: [
      { k: 'name', label: '模板名称', type: 'text', req: true },
      { k: 'scope', label: '范围', type: 'select', options: [['platform', '平台']] },
      { k: 'status', label: '状态', type: 'select', options: [['published', '已发布'], ['draft', '草稿']] }
    ],
    col: { status: badge }
  }
};

let roleCache = [];
let userCache = [];
const lookupCache = { reportTypes: [], customers: [], cases: [] };
async function ensureLookup() {
  if (!roleCache.length) { try { roleCache = (await API.get('/roles', { pageSize: 200 })).list || []; } catch (e) { roleCache = []; } }
  if (!userCache.length) { try { userCache = (await API.get('/users', { pageSize: 200 })).list || []; } catch (e) { userCache = []; } }
  for (const col of Object.keys(lookupCache)) {
    if (!lookupCache[col].length) { try { lookupCache[col] = (await API.get('/' + col, { pageSize: 200 })).list || []; } catch (e) { lookupCache[col] = []; } }
  }
}
function roleName(id) { const r = roleCache.find((x) => x.id === id); return r ? r.name : (id || ''); }
function userName(id) { const u = userCache.find((x) => x.id === id); return u ? u.name : (id || ''); }
function typeName(id) { const r = lookupCache.reportTypes.find((x) => x.id === id); return r ? r.name : (id || ''); }
function customerName(id) { const r = lookupCache.customers.find((x) => x.id === id); return r ? r.name : (id || ''); }
function fmtMoney(v) { return (v == null || v === '') ? '-' : Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }

/* ============ 菜单 ============ */
function menuGroups() {
  if (API.user && API.user.isSuperAdmin) {
    return [
      { title: '平台', items: [{ label: '平台控制台', route: 'dashboard', ic: '🏠' }] },
      { title: '平台管理', items: [
        { label: '公司管理', route: 'list/companies', ic: '🏢' },
        { label: '平台报告模板', route: 'list/reportTemplates', ic: '📑' },
        { label: '操作日志', route: 'list/auditLogs', ic: '🧾' }
      ] }
    ];
  }
  const groups = [
    { title: '工作台', items: [{ label: '工作台', route: 'dashboard', ic: '🏠', perm: null }] },
    { title: '工程', items: [
      { label: '案件列表', route: 'list/cases', ic: '🧪', perm: 'engineering' },
      { label: '样品资料', route: 'list/samples', ic: '📦', perm: 'engineering' },
      { label: '检测产品', route: 'list/products', ic: '📋', perm: 'engineering' },
      { label: '报告统计', route: 'report/statistics', ic: '📊', perm: 'report' },
      { label: '报告运营分析', route: 'analytics', ic: '📈', perm: 'report' }
    ] },
    { title: '报告', items: [
      { label: '报告列表', route: 'list/reports', ic: '📄', perm: 'report' },
      { label: '单份生成', route: 'report/generate', ic: '✍️', perm: 'report' },
      { label: '批量生成', route: 'report/batch', ic: '🗂️', perm: 'report' },
      { label: 'AI 报告助手', route: 'ai/assistant', ic: '🤖', perm: 'report' },
      { label: '报告类型', route: 'list/reportTypes', ic: '🏷️', perm: 'report' }
    ] },
    { title: '电池护照', items: [
      { label: '欧盟电池二维码护照', route: 'eu/list', ic: '🇪🇺', perm: 'battery' },
      { label: '电池产品', route: 'list/batteries', ic: '🔋', perm: 'battery' },
      { label: '批量序列号', route: 'battery/serials', ic: '🔢', perm: 'battery' },
      { label: '二维码模板', route: 'list/batteryTemplates', ic: '🎨', perm: 'battery' },
      { label: '二维码批次', route: 'list/batteryBatches', ic: '🧾', perm: 'battery' },
      { label: '二维码翻译库', route: 'translations', ic: '🈯', perm: 'battery' },
      { label: '语言设置', route: 'list/batteryLanguages', ic: '🌐', perm: 'battery' },
      { label: '序列号规则', route: 'list/serialRules', ic: '🔤', perm: 'battery' },
      { label: '电芯库', route: 'list/cells', ic: '⚡', perm: 'battery' },
      { label: '数据统计', route: 'battery/statistics', ic: '📈', perm: 'battery' }
    ] },
    { title: '市场', items: [
      { label: '渠道市场大厅', route: 'market/offers', ic: '🏬', perm: 'sales' }
    ] },
    { title: '销售', items: [
      { label: '客户管理', route: 'list/customers', ic: '🤝', perm: 'sales' },
      { label: '报价单', route: 'list/quotations', ic: '💰', perm: 'sales' },
      { label: '销售合同', route: 'list/contracts', ic: '📝', perm: 'sales' }
    ] },
    { title: '财务', items: [
      { label: '收款', route: 'list/payments', ic: '💳', perm: 'finance' },
      { label: '应付款', route: 'list/payables', ic: '🧾', perm: 'finance' },
      { label: '发票', route: 'list/invoices', ic: '📃', perm: 'finance' },
      { label: '供应商', route: 'list/suppliers', ic: '🏭', perm: 'finance' },
      { label: '银行账号', route: 'list/bankAccounts', ic: '🏦', perm: 'finance' }
    ] },
    { title: '设置', items: [
      { label: '人员管理', route: 'list/users', ic: '👥', perm: 'setting' },
      { label: '角色管理', route: 'list/roles', ic: '🛡️', perm: 'setting' },
      { label: '部门管理', route: 'list/departments', ic: '🏢', perm: 'setting' },
      { label: '数据字典', route: 'list/dicts', ic: '📚', perm: 'setting' },
      { label: '单号配置', route: 'list/numberConfigs', ic: '🔢', perm: 'setting' },
      { label: '流程配置', route: 'list/processConfigs', ic: '🔀', perm: 'setting' },
      { label: '通知设置', route: 'notify/settings', ic: '📣', perm: 'setting' },
      { label: '通知记录', route: 'notify/logs', ic: '📮', perm: 'report' },
      { label: '操作日志', route: 'list/auditLogs', ic: '🧾', perm: 'setting' }
    ] }
  ];
  return groups.filter((g) => g.items.some((it) => !it.perm || hasPerm(it.perm)));
}

/* ============ 渲染入口 ============ */
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('/').filter(Boolean);
  return { raw: h, top: parts[0] || 'dashboard', key: parts[1] || '', id: parts[2] || '' };
}

function renderLogin() {
  document.getElementById('app').innerHTML = `
  <div class="login-wrap">
    <div class="login-card">
      <h1>检测报告与电池护照合规系统</h1>
      <div class="sub">请输入账号与密码登录</div>
      <form onsubmit="return doLogin(event)">
        <div class="form-item"><label>账号</label><input name="username" placeholder="手机号或管理员账号" autocomplete="username" /></div>
        <div class="form-item"><label>密码</label><input name="upwd" type="password" placeholder="请输入密码" autocomplete="current-password" /></div>
        <div class="form-item"><button class="btn block" type="submit">登 录</button></div>
        <div style="font-size:12px;color:#9ca3af;line-height:1.8">
          演示账号：公司 jizhun / admin123　平台 admin / admin123
        </div>
      </form>
    </div>
  </div>`;
}

async function doLogin(e) {
  e.preventDefault();
  const f = e.target;
  const username = f.username.value.trim();
  const upwd = f.upwd.value;
  try {
    const data = await API.post('/auth/login', { username, upwd });
    API.setSession(data.token, data.user);
    renderShell();
    location.hash = '#/dashboard';
  } catch (err) {
    toast(err.message, 'error');
  }
  return false;
}

function doLogout() {
  API.post('/auth/logout').catch(() => {});
  API.clear();
  location.hash = '#/login';
  renderLogin();
}

function renderShell() {
  const u = API.user || {};
  const groups = menuGroups();
  const h = parseHash().raw;
  let menuHtml = '';
  for (const g of groups) {
    menuHtml += `<div class="menu-group"><div class="group-title">${esc(g.title)}</div>`;
    for (const it of g.items) {
      const active = (h === it.route || (h.split('/')[0] === it.route.split('/')[0] && ['market', 'analytics', 'translations', 'ai', 'notify'].includes(it.route.split('/')[0]))) ? ' active' : '';      menuHtml += `<div class="menu-item${active}" onclick="go('${it.route}')"><span class="ic">${it.ic}</span>${esc(it.label)}</div>`;
    }
    menuHtml += '</div>';
  }
  document.getElementById('app').innerHTML = `
  <div class="layout">
    <aside class="sidebar">
      <div class="brand">检测报告系统<small>电池护照 · 合规管理</small></div>
      ${menuHtml}
    </aside>
    <div class="main">
      <div class="topbar">
        <div class="crumb" id="crumb">工作台</div>
        <div class="user-box">
          <span class="role-tag">${esc(u.roleName || (u.isSuperAdmin ? '平台超管' : '成员'))}</span>
          <span>${esc(u.name || u.username)}</span>
          <a href="javascript:;" onclick="go('profile')">个人中心</a>
          <a href="javascript:;" onclick="doLogout()">退出</a>
        </div>
      </div>
      <div class="content" id="view">加载中…</div>
    </div>
  </div>`;
}

/* ============ 通用表单控件 ============ */
function fieldInput(f, val) {
  const v = val == null ? '' : val;
  const full = f.full ? ' full' : '';
  if (f.type === 'textarea') {
    return `<div class="form-item${full}"><label>${esc(f.label)}${f.req ? ' *' : ''}</label><textarea name="${f.k}" rows="${f.rows || 3}">${esc(v)}</textarea></div>`;
  }
  if (f.type === 'select') {
    let opts = '<option value="">请选择</option>';
    const list = f.options || [];
    for (const o of list) {
      const [value, label] = Array.isArray(o) ? o : [o, o];
      opts += `<option value="${esc(value)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(label)}</option>`;
    }
    return `<div class="form-item${full}"><label>${esc(f.label)}${f.req ? ' *' : ''}</label><select name="${f.k}">${opts}</select></div>`;
  }
  if (f.type === 'number') return `<div class="form-item${full}"><label>${esc(f.label)}${f.req ? ' *' : ''}</label><input type="number" name="${f.k}" value="${esc(v)}" /></div>`;
  if (f.type === 'date') return `<div class="form-item${full}"><label>${esc(f.label)}${f.req ? ' *' : ''}</label><input type="date" name="${f.k}" value="${esc(v)}" /></div>`;
  if (f.type === 'password') return `<div class="form-item${full}"><label>${esc(f.label)}${f.req ? ' *' : ''}</label><input type="password" name="${f.k}" value="" autocomplete="new-password" /></div>`;
  return `<div class="form-item${full}"><label>${esc(f.label)}${f.req ? ' *' : ''}</label><input type="text" name="${f.k}" value="${esc(v)}" /></div>`;
}

async function resolveOptions(schema) {
  const map = {};
  const needed = new Set();
  for (const f of schema.fields) if (f.optionsFrom) needed.add(f.optionsFrom);
  await Promise.all([...needed].map(async (col) => {
    try {
      const data = await API.get('/' + col, { pageSize: 200 });
      map[col] = (data.list || []).map((x) => [x.id, x.name || x.no || x.title || x.model || x.id]);
    } catch (e) { map[col] = []; }
  }));
  return map;
}

/* ============ 视图 ============ */
async function renderView() {
  const h = parseHash();
  const view = document.getElementById('view');
  if (!view) return;
  if (!API.user) { renderLogin(); return; }
  await ensureLookup();
  let crumb = '工作台';
  if (h.top === 'dashboard' || h.top === '') {
    view.innerHTML = await dashboardHtml();
  } else if (h.top === 'list' && SCHEMAS[h.key]) {
    crumb = SCHEMAS[h.key].title + '管理';
    view.innerHTML = await listHtml(h.key);
  } else if (h.top === 'form' && SCHEMAS[h.key]) {
    crumb = SCHEMAS[h.key].title;
    view.innerHTML = SCHEMAS[h.key].customForm ? await quotationFormHtml(h.id) : await formHtml(h.key, h.id);
    if (SCHEMAS[h.key].customForm) quotationCalc();
  } else if (h.top === 'eu' && h.key === 'list') { crumb = '欧盟电池二维码护照'; view.innerHTML = await euListHtml(); }
  else if (h.top === 'eu' && (h.key === 'new' || h.key === 'edit')) { crumb = h.key === 'new' ? '添加欧盟电池护照' : '编辑欧盟电池护照'; view.innerHTML = await euEditHtml(h.id); euRenderSection(); }
  else if (h.top === 'report' && h.key === 'generate') { crumb = '单份生成'; view.innerHTML = await reportGenerateHtml(); renderTypeFields(); }
  else if (h.top === 'report' && h.key === 'batch') { crumb = '批量生成'; view.innerHTML = await reportBatchHtml(); }
  else if (h.top === 'report' && h.key === 'statistics') { crumb = '报告统计'; view.innerHTML = await reportStatisticsHtml(); }
  else if (h.top === 'battery' && h.key === 'serials') { crumb = '批量序列号'; view.innerHTML = await batterySerialsHtml(); }
  else if (h.top === 'battery' && h.key === 'statistics') { crumb = '电池数据统计'; view.innerHTML = await batteryStatisticsHtml(); }
  else if (h.top === 'profile') { crumb = '个人中心'; view.innerHTML = await profileHtml(); }
  else if (typeof extRoute === 'function' && extRoute(h)) { const r = await extView(h); crumb = r.crumb; view.innerHTML = r.html; }
  else { view.innerHTML = '<div class="empty">页面不存在</div>'; }
  const c = document.getElementById('crumb');
  if (c) c.textContent = crumb;
}

/* ============ 工作台 ============ */
async function dashboardHtml() {
  let counts, recent, todos = {}, finance = {};
  try { const d = await API.get('/dashboard'); counts = d.counts; recent = d.recentReports || []; todos = d.todos || {}; finance = d.finance || {}; }
  catch (e) { return `<div class="empty">${esc(e.message)}</div>`; }
  const items = [
    ['报告', counts.reports, 'list/reports'], ['案件', counts.cases, 'list/cases'],
    ['客户', counts.customers, 'list/customers'], ['欧盟护照', counts.euPassports, 'eu/list'],
    ['收款', counts.payments, 'list/payments'], ['报价单', counts.quotations, 'list/quotations']
  ];
  const cards = items.map((x) => `<div class="stat-card" style="cursor:pointer" onclick="go('${x[2]}')"><div class="num">${x[1]}</div><div class="lbl">${x[0]}</div></div>`).join('');
  const todoItems = [
    ['待处理报价', todos.pendingQuotations, 'list/quotations'], ['待审核/草稿报告', todos.draftReports, 'list/reports'],
    ['超期案件', todos.overdueCases, 'list/cases'], ['超期未交报告', todos.overdueReports, 'list/reports']
  ];
  const finItems = [['本月报价合计（元）', fmtMoney(finance.monthQuotationTotal)], ['已成交金额（元）', fmtMoney(finance.acceptedTotal)], ['报告费用合计（元）', fmtMoney(finance.reportFeeTotal)], ['已收款 / 待付款（元）', fmtMoney(finance.collected) + ' / ' + fmtMoney(finance.payable)]];
  let rows = '<tr><td colspan="5" class="empty">暂无报告</td></tr>';
  if (recent.length) {
    rows = recent.map((r) => `<tr>
      <td>${esc(r.no)}</td><td>${esc(r.title)}</td><td>${badge(r.status)}</td>
      <td>${r.dueDate ? esc(r.dueDate) + (r.urgency === 'expedited' ? ' <span class="badge red">加急</span>' : '') : '-'}</td>
      <td>${fmtDate(r.createdAt)}</td>
      <td class="ops"><button class="btn sm secondary" onclick="showReport('${r.id}')">查看</button></td>
    </tr>`).join('');
  }
  return `
  <div class="cards">${cards}</div>
  <div class="cards">
    ${todoItems.map((x) => `<div class="stat-card" style="cursor:pointer;${x[1] ? 'border-left:3px solid #f59e0b' : ''}" onclick="go('${x[2]}')"><div class="num">${x[1]}</div><div class="lbl">${x[0]}</div></div>`).join('')}
  </div>
  <div class="cards">
    ${finItems.map((x) => `<div class="stat-card"><div class="num" style="font-size:18px">${x[1]}</div><div class="lbl">${x[0]}</div></div>`).join('')}
  </div>
  <div class="panel">
    <div class="panel-head"><div class="title">最近报告</div><button class="btn sm secondary" onclick="go('list/reports')">全部报告</button></div>
    <table><thead><tr><th>报告编号</th><th>标题</th><th>状态</th><th>应交日期</th><th>时间</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table>
  </div>`;
}

/* ============ 通用列表 ============ */
async function listHtml(key) {
  const s = SCHEMAS[key];
  let data;
  try { data = await API.get('/' + s.api, { pageSize: 50, q: (window._q || '') }); }
  catch (e) { return `<div class="empty">${esc(e.message)}</div>`; }
  const list = data.list || [];
  let head = '<tr>';
  for (const [k, label] of s.columns) head += `<th>${esc(label)}</th>`;
  head += '<th>操作</th></tr>';
  let body = '';
  if (!list.length) body = `<tr><td colspan="${s.columns.length + 1}" class="empty">暂无数据</td></tr>`;
  for (const r of list) {
    body += '<tr>';
    for (const [k, label] of s.columns) {
      const fmt = (s.col && s.col[k]);
      const raw = r[k];
      body += `<td>${fmt ? fmt(raw) : esc(raw == null ? '' : raw)}</td>`;
    }
    body += `<td class="ops">${rowOps(key, r)}</td></tr>`;
  }
  const addBtn = s.readonly ? '' : `<button class="btn" onclick="go('form/${key}')">新增${esc(s.title)}</button>`;
  const searchBox = `<input class="search" placeholder="搜索…" value="${esc(window._q || '')}" onkeydown="if(event.key==='Enter'){window._q=this.value;reload()}" />`;
  return `
  <div class="panel">
    <div class="panel-head"><div class="title">${esc(s.title)}管理</div>${addBtn}</div>
    <div class="panel-body">
      <div class="toolbar">${searchBox}<span style="color:var(--muted);font-size:12px">共 ${data.total} 条</span></div>
      <table><thead>${head}</thead><tbody>${body}</tbody></table>
    </div>
  </div>`;
}

function rowOps(key, r) {
  if (key === 'reports') {
    let ops = `<button class="btn sm secondary" onclick="showReport('${r.id}')">查看</button>`;
    if (r.status === 'draft') ops += `<button class="btn sm" onclick="submitReport('${r.id}')">提交审核</button>`;
    if (r.status === 'pending') ops += `<button class="btn sm" style="background:#0f766e" onclick="publishReport('${r.id}')">签发</button>`;
    if (r.status === 'draft' || r.status === 'pending' || r.status === 'published') ops += `<button class="btn sm danger" onclick="voidReport('${r.id}')">作废</button>`;
    if (r.status === 'published') ops += `<button class="btn sm secondary" onclick="showQr('/r/${r.qrToken}')">二维码</button><button class="btn sm secondary" onclick="notifyReport('${r.id}')">通知客户</button>`;
    return ops;
  }
  if (key === 'quotations') {
    const st = (s, label, cls) => `<button class="btn sm ${cls || 'secondary'}" onclick="setStatus('quotations','${r.id}','${s}')">${label}</button>`;
    let ops = `<button class="btn sm secondary" onclick="editForm('quotations','${r.id}')">编辑</button>`;
    if (r.status === 'draft' || r.status === 'pending') ops += st('sent', '发送');
    if (r.status === 'pending') ops += st('rejected', '驳回', 'danger');
    if (r.status === 'sent') ops += st('accepted', '客户接受', '') + st('rejected', '客户拒绝', 'danger') + st('expired', '过期');
    if (r.status === 'accepted') ops += st('done', '转合同/完成');
    ops += `<button class="btn sm secondary" onclick="quotationPrint('${r.id}')">打印</button>`;
    return ops;
  }
  if (key === 'cases') {
    return `<button class="btn sm secondary" onclick="editForm('cases','${r.id}')">编辑</button>
      ${r.status !== 'done' ? `<button class="btn sm secondary" onclick="setStatus('cases','${r.id}','done')">完成</button>` : ''}
      <button class="btn sm danger" onclick="delRow('cases','${r.id}')">删除</button>`;
  }
  if (key === 'batteries') {
    return `<button class="btn sm secondary" onclick="editForm('batteries','${r.id}')">编辑</button>
      <button class="btn sm secondary" onclick="showQr('/b/${r.qrToken}')">二维码</button>
      <button class="btn sm" onclick="showBatteryDynamic('${r.id}')">动态</button>
      <a class="btn sm secondary" href="/p/${r.qrToken}" target="_blank">护照页</a>`;
  }
  if (key === 'auditLogs' || SCHEMAS[key].readonly) return '';
  return `<button class="btn sm secondary" onclick="editForm('${key}','${r.id}')">编辑</button>
    <button class="btn sm danger" onclick="delRow('${key}','${r.id}')">删除</button>`;
}

/* ============ 通用表单 ============ */
async function formHtml(key, id) {
  const s = SCHEMAS[key];
  let rec = {};
  if (id) { try { rec = await API.get('/' + s.api + '/' + id); } catch (e) { return `<div class="empty">${esc(e.message)}</div>`; } }
  const optsMap = await resolveOptions(s);
  const fields = s.fields.map((f) => {
    let field = f;
    if (f.optionsFrom && optsMap[f.optionsFrom]) field = { ...f, options: optsMap[f.optionsFrom] };
    return fieldInput(field, rec[f.k]);
  }).join('');
  return `
  <div class="panel">
    <div class="panel-head"><div class="title">${id ? '编辑' : '新增'}${esc(s.title)}</div>
      <button class="btn sm secondary" onclick="history.back()">返回</button></div>
    <div class="panel-body">
      <form onsubmit="return submitForm(event,'${key}','${id || ''}')">
        <div class="form-grid">${fields}</div>
        <div style="margin-top:18px;display:flex;gap:10px">
          <button class="btn" type="submit">保存</button>
          <button class="btn secondary" type="button" onclick="history.back()">取消</button>
        </div>
      </form>
    </div>
  </div>`;
}

async function submitForm(e, key, id) {
  e.preventDefault();
  const s = SCHEMAS[key];
  const f = e.target;
  const body = {};
  for (const field of s.fields) {
    const el = f[field.k];
    if (!el) continue;
    let v = el.value;
    if (field.type === 'number') v = v === '' ? null : Number(v);
    if (field.req && (v === '' || v == null)) { toast(field.label + ' 为必填', 'error'); return false; }
    body[field.k] = v;
  }
  // 角色 permissions 转为数组
  if (key === 'roles' && typeof body.permissions === 'string') body.permissions = body.permissions.split(',').map((x) => x.trim()).filter(Boolean);
  if (key === 'processConfigs' && typeof body.steps === 'string') body.steps = body.steps.split(',').map((x) => x.trim()).filter(Boolean);
  if (key === 'users') { if (!body.password) delete body.password; }
  try {
    if (id) await API.put('/' + s.api + '/' + id, body);
    else await API.post('/' + s.api, body);
    toast('保存成功');
    go('list/' + key);
  } catch (err) { toast(err.message, 'error'); }
  return false;
}

function editForm(key, id) { go('form/' + key + '/' + id); }

async function delRow(key, id) {
  if (!confirm('确认删除该记录？')) return;
  try { await API.del('/' + SCHEMAS[key].api + '/' + id); toast('已删除'); reload(); }
  catch (e) { toast(e.message, 'error'); }
}

/* ============ 报告生成 / 批量 / 统计 ============ */
async function reportGenerateHtml() {
  let types = [];
  try { types = (await API.get('/reportTypes', { pageSize: 200 })).list || []; } catch (e) {}
  if (!types.length) return `<div class="empty">请先在「报告类型」中配置报告类型</div>`;
  const pre = window._aiPrefill || {};            // 从「AI 报告助手」带来的预填内容
  let typeSel = '<select id="rtSel" onchange="renderTypeFields()">';
  for (const t of types) typeSel += `<option value="${t.id}"${pre.typeId === t.id ? ' selected' : ''}>${esc(t.name)}</option>`;
  typeSel += '</select>';
  const caseOpts = '<option value="">不关联</option>' + lookupCache.cases.map((c) => `<option value="${c.id}">${esc(c.no || '')} ${esc(c.title)}</option>`).join('');
  return `
  <div class="panel"><div class="panel-head"><div class="title">单份报告生成</div></div><div class="panel-body">
    <div class="form-grid">
      <div class="form-item"><label>报告类型</label>${typeSel}</div>
      <div class="form-item"><label>加急程度（决定费用与周期）</label><select id="rtUrgency" onchange="renderCosting()"><option value="standard">标准周期</option><option value="expedited">加急（周期减半，加急费）</option></select></div>
      <div class="form-item"><label>关联案件</label><select id="rtCase">${caseOpts}</select></div>
      <div class="form-item"><label>费用 / 周期 / 应交日期</label><div id="rtCost" class="hint">—</div></div>
    </div>
    <div id="rtFields">加载中…</div>
  </div></div>`;
}

function renderCosting() {
  const sel = document.getElementById('rtSel'), urg = document.getElementById('rtUrgency'), box = document.getElementById('rtCost');
  if (!sel || !box) return;
  const t = lookupCache.reportTypes.find((x) => x.id === sel.value) || {};
  const exp = urg && urg.value === 'expedited';
  const fee = exp ? (t.expeditedFee || Math.round((t.defaultFee || 0) * 1.5)) : (t.defaultFee || 0);
  const cycle = exp ? (t.expeditedCycleDays || Math.ceil((t.defaultCycleDays || 0) / 2)) : (t.defaultCycleDays || 0);
  const d = new Date(); d.setDate(d.getDate() + cycle);
  box.innerHTML = `<b style="color:#0f766e;font-size:15px">¥ ${fmtMoney(fee)}</b> ｜ 标准 ${t.defaultCycleDays || '-'} 天${exp ? ' → 加急 ' + cycle + ' 天' : '（' + cycle + ' 个工作日）'} ｜ 应交 <b>${cycle ? d.toISOString().slice(0, 10) : '-'}</b>`;
}

async function renderTypeFields() {
  const sel = document.getElementById('rtSel');
  const box = document.getElementById('rtFields');
  if (!sel || !box) return;
  renderCosting();
  let types = lookupCache.reportTypes;
  const t = types.find((x) => x.id === sel.value);
  if (!t) { box.innerHTML = ''; return; }
  const pre = (window._aiPrefill && window._aiPrefill.typeId === t.id) ? window._aiPrefill : {};   // AI 识别结果的预填值
  let html = `<div class="form-grid">
    <div class="form-item"><label>报告标题</label><input name="title" value="${esc(pre.title || t.name)}" /></div>
    <div class="form-item"><label>客户</label><select name="customerId"><option value="">请选择</option>${lookupCache.customers.map((c) => `<option value="${c.id}"${pre.customerId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>`;
  for (const f of (t.fields || [])) {
    html += `<div class="form-item${f.type === 'textarea' ? ' full' : ''}"><label>${esc(f.label)}${f.required ? ' *' : ''}</label>`;
    const pv = esc((pre.data || {})[f.key] || '');
    if (f.type === 'textarea') html += `<textarea name="data_${f.key}" rows="3">${pv}</textarea>`;
    else if (f.type === 'date') html += `<input type="date" name="data_${f.key}" value="${pv}" />`;
    else html += `<input type="text" name="data_${f.key}" value="${pv}" />`;
    html += '</div>';
  }
  html += '</div>';
  if (pre.data) { html += `<div class="hint" style="margin-bottom:12px">已带入「AI 报告助手」的识别结果，请核对后再生成报告。</div>`; window._aiPrefill = null; }
  html += `<div style="margin-top:16px;display:flex;gap:10px"><button class="btn" onclick="doGenerateReport()">生成报告（草稿）</button><button class="btn secondary" onclick="doGenerateReport(true)">生成并提交审核</button></div>`;
  box.innerHTML = html;
}

async function doGenerateReport(submit) {
  const sel = document.getElementById('rtSel');
  const box = document.getElementById('rtFields');
  const typeId = sel.value;
  const data = {};
  const tEl = box.querySelector('[name="title"]');
  const cEl = box.querySelector('[name="customerId"]');
  data.title = tEl ? tEl.value : '';
  data.customerId = cEl ? cEl.value : '';
  const inputs = box.querySelectorAll('[name^="data_"]');
  for (const el of inputs) data[el.name.slice(5)] = el.value;
  const missing = ((lookupCache.reportTypes.find((x) => x.id === typeId) || {}).fields || []).filter((f) => f.required && !data[f.key]).map((f) => f.label);
  if (missing.length) { toast('必填项未填：' + missing.join('、'), 'error'); return; }
  try {
    const r = await API.post('/reports/generate', { typeId, data, urgency: document.getElementById('rtUrgency').value, caseId: document.getElementById('rtCase').value });
    if (submit) await API.post('/reports/' + r.id + '/submit');
    toast('已生成 ' + r.no + '（费用 ¥' + fmtMoney(r.fee) + '，周期 ' + r.cycleDays + ' 天，应交 ' + r.dueDate + '）');
    go('list/reports');
  } catch (e) { toast(e.message, 'error'); }
}

async function reportBatchHtml() {
  let types = [];
  try { types = (await API.get('/reportTypes', { pageSize: 200 })).list || []; } catch (e) {}
  let opts = types.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
  return `<div class="panel"><div class="panel-head"><div class="title">批量生成报告</div></div><div class="panel-body">
    <div class="form-grid">
      <div class="form-item"><label>报告类型</label><select id="btType">${opts}</select></div>
      <div class="form-item"><label>委托单位</label><input id="btClient" /></div>
      <div class="form-item full"><label>样品清单（每行一个样品名称）</label><textarea id="btRows" rows="8" placeholder="样品A&#10;样品B&#10;样品C"></textarea></div>
      <div class="form-item full"><label>检测依据</label><input id="btStd" /></div>
      <div class="form-item full"><label>检测结论</label><textarea id="btConclusion" rows="2"></textarea></div>
    </div>
    <div style="margin-top:16px"><button class="btn" onclick="doBatchGenerate()">批量生成</button></div>
  </div></div>`;
}

async function doBatchGenerate() {
  const typeId = document.getElementById('btType').value;
  const client = document.getElementById('btClient').value;
  const std = document.getElementById('btStd').value;
  const conclusion = document.getElementById('btConclusion').value;
  const lines = document.getElementById('btRows').value.split('\n').map((x) => x.trim()).filter(Boolean);
  if (!lines.length) { toast('请填写样品清单', 'error'); return; }
  const rows = lines.map((name) => ({ title: name, client, sampleName: name, testStandard: std, conclusion }));
  try { const r = await API.post('/reports/batch', { typeId, rows }); toast('已生成 ' + r.length + ' 份'); go('list/reports'); }
  catch (e) { toast(e.message, 'error'); }
}

async function reportStatisticsHtml() {
  let d;
  try { d = await API.get('/statistics/reports'); } catch (e) { return `<div class="empty">${esc(e.message)}</div>`; }
  const statusLabels = { draft: '草稿', pending: '待审核', published: '已发布', void: '已作废' };
  const max = Math.max(1, ...Object.values(d.byStatus || {}));
  let bars = Object.entries(d.byStatus || {}).map(([k, v]) => `<div class="bar-row"><div class="name">${statusLabels[k] || k}</div><div class="bar"><div class="fill" style="width:${Math.round(v / max * 100)}%"></div></div><div class="val">${v}</div></div>`).join('');
  let typeBars = Object.entries(d.byType || {}).map(([k, v]) => `<div class="bar-row"><div class="name">${esc(k)}</div><div class="bar"><div class="fill" style="width:${Math.round(v / Math.max(1, ...Object.values(d.byType)) * 100)}%"></div></div><div class="val">${v}</div></div>`).join('');
  const daysBars = (d.days || []).map((x) => `<div class="bar-row"><div class="name">${x.date.slice(5)}</div><div class="bar"><div class="fill" style="width:${Math.round(x.count / Math.max(1, ...(d.days || []).map((y) => y.count)) * 100)}%"></div></div><div class="val">${x.count}</div></div>`).join('');
  return `<div class="cards"><div class="stat-card"><div class="num">${d.total}</div><div class="lbl">报告总数</div></div></div>
  <div class="panel"><div class="panel-head"><div class="title">按状态</div></div><div class="panel-body">${bars || '<div class="empty">暂无数据</div>'}</div></div>
  <div class="panel"><div class="panel-head"><div class="title">按类型</div></div><div class="panel-body">${typeBars || '<div class="empty">暂无数据</div>'}</div></div>
  <div class="panel"><div class="panel-head"><div class="title">近 7 天生成趋势</div></div><div class="panel-body">${daysBars || '<div class="empty">暂无数据</div>'}</div></div>`;
}

/* ============ 电池：批量序列号 / 统计 / 动态 ============ */
async function batterySerialsHtml() {
  let products = [];
  try { products = (await API.get('/products', { pageSize: 200 })).list || []; } catch (e) {}
  const opts = products.map((p) => `<option value="${p.id}">${esc(p.name + ' ' + (p.model || ''))}</option>`).join('');
  return `<div class="panel"><div class="panel-head"><div class="title">批量生成电池序列号</div></div><div class="panel-body">
    <div class="form-grid">
      <div class="form-item"><label>产品</label><select id="bsProduct">${opts}</select></div>
      <div class="form-item"><label>批次号</label><input id="bsBatch" placeholder="LOT20261201" /></div>
      <div class="form-item"><label>前缀</label><input id="bsPrefix" value="JZ" /></div>
      <div class="form-item"><label>起始序号</label><input id="bsStart" type="number" value="1" /></div>
      <div class="form-item full"><label>生成数量</label><input id="bsCount" type="number" value="10" /></div>
    </div>
    <div style="margin-top:16px"><button class="btn" onclick="doBatterySerials()">生成</button></div>
  </div></div>`;
}

async function doBatterySerials() {
  const body = {
    productId: document.getElementById('bsProduct').value,
    batch: document.getElementById('bsBatch').value,
    prefix: document.getElementById('bsPrefix').value,
    startSeq: document.getElementById('bsStart').value,
    count: document.getElementById('bsCount').value
  };
  try { const r = await API.post('/batteries/generate-serials', body); toast('已生成 ' + r.length + ' 个序列号'); go('list/batteries'); }
  catch (e) { toast(e.message, 'error'); }
}

async function batteryStatisticsHtml() {
  let d;
  try { d = await API.get('/batteries/statistics'); } catch (e) { return `<div class="empty">${esc(e.message)}</div>`; }
  const labels = { in_stock: '在库', in_use: '使用中', recycled: '已回收', unknown: '未知' };
  const max = Math.max(1, ...Object.values(d.byStatus || {}));
  const bars = Object.entries(d.byStatus || {}).map(([k, v]) => `<div class="bar-row"><div class="name">${labels[k] || k}</div><div class="bar"><div class="fill" style="width:${Math.round(v / max * 100)}%"></div></div><div class="val">${v}</div></div>`).join('');
  return `<div class="cards"><div class="stat-card"><div class="num">${d.total}</div><div class="lbl">电池总数</div></div></div>
  <div class="panel"><div class="panel-head"><div class="title">按状态分布</div></div><div class="panel-body">${bars || '<div class="empty">暂无数据</div>'}</div></div>`;
}

/* ============ 报告查看 / 二维码 / 动态弹窗 ============ */
function showQr(path) {
  const url = location.origin + path;
  document.body.insertAdjacentHTML('beforeend', `
  <div class="modal-mask" onclick="if(event.target===this)this.remove()">
    <div class="modal" style="width:420px">
      <div class="modal-head"><div class="t">二维码</div><button class="btn sm secondary" onclick="this.closest('.modal-mask').remove()">关闭</button></div>
      <div class="modal-body qr-box">
        <img src="/api/qr?text=${encodeURIComponent(url)}&size=320" alt="二维码" style="max-width:100%" />
        <div style="margin-top:10px;font-size:12px;color:var(--muted);word-break:break-all">${esc(url)}</div>
        <a class="btn sm" style="margin-top:12px" href="${esc(url)}" target="_blank">打开公开页</a>
      </div>
    </div>
  </div>`);
}

async function showReport(id) {
  let r;
  try { r = await API.get('/reports/' + id); } catch (e) { toast(e.message, 'error'); return; }
  let type;
  try { type = await API.get('/reportTypes/' + r.typeId); } catch (e) { type = null; }
  const fields = (type && type.fields) || [];
  const hist = (r.history || []).map((h) => `<div style="font-size:12px;color:#6b7280">${fmtDate(h.at)} · ${({ create: '生成', submit: '提交审核', publish: '签发', void: '作废' })[h.action] || h.action} · ${esc(h.by || '')}</div>`).join('');
  let kv = `<div class="kv"><div class="k">报告编号</div><div class="v">${esc(r.no)}　${badge(r.status)}</div>
    <div class="k">报告类型</div><div class="v">${esc(type ? type.name : '')}</div>
    <div class="k">费用 / 周期 / 应交</div><div class="v">¥ ${fmtMoney(r.fee)} ｜ ${r.cycleDays || '-'} 个工作日 ｜ ${esc(r.dueDate || '-')} ${r.urgency === 'expedited' ? badge('expedited') : ''}</div>
    <div class="k">关联案件</div><div class="v">${esc((lookupCache.cases.find((c) => c.id === r.caseId) || {}).no || '-')}</div>
    <div class="k">流程记录</div><div class="v">${hist || '-'}</div></div>`;
  if (r.data && fields.length) {
    kv += '<div style="margin-top:12px" class="kv">';
    for (const f of fields) {
      kv += `<div class="k">${esc(f.label)}</div><div class="v">${esc(r.data[f.key] == null ? '' : r.data[f.key])}</div>`;
    }
    kv += '</div>';
  }
  document.body.insertAdjacentHTML('beforeend', `
  <div class="modal-mask" onclick="if(event.target===this)this.remove()">
    <div class="modal">
      <div class="modal-head"><div class="t">报告详情</div><button class="btn sm secondary" onclick="this.closest('.modal-mask').remove()">关闭</button></div>
      <div class="modal-body">${kv}</div>
      <div class="modal-foot"><button class="btn secondary" onclick="showQr('/r/${r.qrToken}')">查看二维码</button></div>
    </div>
  </div>`);
}

async function publishReport(id) {
  try { await API.post('/reports/' + id + '/publish'); toast('已签发，二维码验证页生效'); reload(); } catch (e) { toast(e.message, 'error'); }
}
async function submitReport(id) {
  try { await API.post('/reports/' + id + '/submit'); toast('已提交审核'); reload(); } catch (e) { toast(e.message, 'error'); }
}
async function voidReport(id) {
  if (!confirm('确认作废该报告？')) return;
  try { await API.post('/reports/' + id + '/void'); toast('已作废'); reload(); } catch (e) { toast(e.message, 'error'); }
}
async function setStatus(col, id, status) {
  try { await API.post('/' + col + '/' + id + '/status', { status }); toast('状态已更新'); reload(); } catch (e) { toast(e.message, 'error'); }
}

/* ============ 报价单（费用 / 周期）============ */
async function quotationFormHtml(id) {
  let rec = { customerId: '', urgency: 'standard', items: [{ name: '', qty: 1, unitPrice: '', cycleDays: '' }], remark: '', validUntil: '' };
  if (id) { try { rec = await API.get('/quotations/' + id); } catch (e) { return `<div class="empty">${esc(e.message)}</div>`; } }
  if (!Array.isArray(rec.items) || !rec.items.length) rec.items = [{ name: '', qty: 1, unitPrice: '', cycleDays: '' }];
  const custOpts = lookupCache.customers.map((c) => `<option value="${c.id}" ${rec.customerId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  const rowHtml = (it, i) => `<tr>
    <td><input style="width:100%" name="it_name_${i}" value="${esc(it.name)}" placeholder="如 UN38.3 全项（T1-T8）" oninput="quotationCalc()" /></td>
    <td><input style="width:70px" type="number" name="it_qty_${i}" value="${esc(it.qty)}" oninput="quotationCalc()" /></td>
    <td><input style="width:110px" type="number" name="it_price_${i}" value="${esc(it.unitPrice)}" oninput="quotationCalc()" /></td>
    <td><input style="width:80px" type="number" name="it_cycle_${i}" value="${esc(it.cycleDays)}" placeholder="天" oninput="quotationCalc()" /></td>
    <td><button type="button" class="btn sm danger" onclick="this.closest('tr').remove();quotationCalc()">删除</button></td></tr>`;
  return `
  <div class="panel"><div class="panel-head"><div class="title">${id ? '编辑' : '新增'}报价单 <span style="color:#9ca3af;font-size:12px;font-weight:normal">${esc(rec.no || '')}</span></div>
    <button class="btn sm secondary" onclick="go('list/quotations')">返回</button></div>
  <div class="panel-body">
    <form onsubmit="return quotationSave(event,'${id || ''}')">
      <div class="form-grid">
        <div class="form-item"><label>客户 *</label><select id="qtCustomer">${custOpts}</select></div>
        <div class="form-item"><label>加急程度</label><select id="qtUrgency" onchange="quotationCalc()"><option value="standard" ${rec.urgency !== 'expedited' ? 'selected' : ''}>标准</option><option value="expedited" ${rec.urgency === 'expedited' ? 'selected' : ''}>加急（周期减半，加收 30%）</option></select></div>
        <div class="form-item"><label>报价有效期至</label><input type="date" id="qtValid" value="${esc(rec.validUntil || '')}" /></div>
        <div class="form-item"><label>状态</label><div>${badge(rec.status || 'draft')}</div></div>
      </div>
      <table style="margin-top:8px"><thead><tr><th style="width:45%">费用项目</th><th>数量</th><th>单价（元）</th><th>周期（工作日）</th><th></th></tr></thead>
        <tbody id="qtItems">${rec.items.map(rowHtml).join('')}</tbody></table>
      <div style="margin:8px 0 16px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <button type="button" class="btn sm secondary" onclick="quotationAddRow()">＋ 添加项目</button>
        <span style="color:#9ca3af;font-size:12px">常用项目：</span>
        <button type="button" class="btn sm secondary" onclick="quotationQuick('UN38.3 全项（T1-T8）',5000,7)">UN38.3 全项 ¥5000 / 7天</button>
        <button type="button" class="btn sm secondary" onclick="quotationQuick('MSDS 化学品安全技术说明书',800,3)">MSDS ¥800 / 3天</button>
        <button type="button" class="btn sm secondary" onclick="quotationQuick('运输鉴定书',1000,2)">运输鉴定书 ¥1000 / 2天</button>
      </div>
      <div class="form-grid" id="qtSummary">
        <div class="form-item"><label>费用合计（元）</label><div id="qtTotal" style="font-size:18px;font-weight:700;color:#0f766e">0</div></div>
        <div class="form-item"><label>加急费（元）</label><div id="qtExp">0</div></div>
        <div class="form-item"><label>标准周期 / 交付周期（天）</label><div id="qtCycle">-</div></div>
        <div class="form-item"><label>报价总计（元）</label><div id="qtGrand" style="font-size:18px;font-weight:700">0</div></div>
      </div>
      <div class="form-item full"><label>说明</label><textarea id="qtRemark" rows="2">${esc(rec.remark || '')}</textarea></div>
      <div style="display:flex;gap:10px;margin-top:12px">
        <button class="btn" type="submit">保存报价单</button>
        <button class="btn secondary" type="button" onclick="quotationSave(null,'${id || ''}',true)">保存并发送客户</button>
        <button class="btn secondary" type="button" onclick="go('list/quotations')">取消</button>
      </div>
    </form>
  </div></div>`;
}
function quotationAddRow() {
  const tb = document.getElementById('qtItems');
  const i = tb.children.length;
  tb.insertAdjacentHTML('beforeend', `<tr><td><input style="width:100%" name="it_name_${i}" oninput="quotationCalc()" /></td><td><input style="width:70px" type="number" name="it_qty_${i}" value="1" oninput="quotationCalc()" /></td><td><input style="width:110px" type="number" name="it_price_${i}" oninput="quotationCalc()" /></td><td><input style="width:80px" type="number" name="it_cycle_${i}" oninput="quotationCalc()" /></td><td><button type="button" class="btn sm danger" onclick="this.closest('tr').remove();quotationCalc()">删除</button></td></tr>`);
}
function quotationQuick(name, price, days) {
  const tb = document.getElementById('qtItems'); if (!tb) return;
  const empty = Array.from(tb.children).find((tr) => !tr.querySelector('[name^=it_name_]').value);
  if (empty) empty.remove();
  const i = tb.children.length;
  tb.insertAdjacentHTML('beforeend', `<tr><td><input style="width:100%" name="it_name_${i}" value="${esc(name)}" oninput="quotationCalc()" /></td><td><input style="width:70px" type="number" name="it_qty_${i}" value="1" oninput="quotationCalc()" /></td><td><input style="width:110px" type="number" name="it_price_${i}" value="${price}" oninput="quotationCalc()" /></td><td><input style="width:80px" type="number" name="it_cycle_${i}" value="${days}" oninput="quotationCalc()" /></td><td><button type="button" class="btn sm danger" onclick="this.closest('tr').remove();quotationCalc()">删除</button></td></tr>`);
  quotationCalc();
}
function quotationCalc() {
  const tb = document.getElementById('qtItems'); if (!tb) return;
  let total = 0, maxCycle = 0;
  for (const tr of tb.children) {
    const q = Number((tr.querySelector('[name^=it_qty_]') || {}).value) || 0;
    const p = Number((tr.querySelector('[name^=it_price_]') || {}).value) || 0;
    const c = Number((tr.querySelector('[name^=it_cycle_]') || {}).value) || 0;
    total += q * p; maxCycle = Math.max(maxCycle, c);
  }
  const exp = document.getElementById('qtUrgency').value === 'expedited';
  const expFee = exp ? Math.round(total * 0.3) : 0;
  document.getElementById('qtTotal').textContent = fmtMoney(total);
  document.getElementById('qtExp').textContent = fmtMoney(expFee);
  document.getElementById('qtCycle').textContent = maxCycle + ' 天' + (exp ? ' → 加急 ' + Math.max(1, Math.ceil(maxCycle / 2)) + ' 天' : '');
  document.getElementById('qtGrand').textContent = fmtMoney(total + expFee);
}
function quotationCollect() {
  const items = [];
  for (const tr of document.getElementById('qtItems').children) {
    const name = tr.querySelector('[name^=it_name_]').value.trim();
    if (!name) continue;
    items.push({ name, qty: Number(tr.querySelector('[name^=it_qty_]').value) || 1, unitPrice: Number(tr.querySelector('[name^=it_price_]').value) || 0, cycleDays: Number(tr.querySelector('[name^=it_cycle_]').value) || 0 });
  }
  return { customerId: document.getElementById('qtCustomer').value, urgency: document.getElementById('qtUrgency').value, validUntil: document.getElementById('qtValid').value, remark: document.getElementById('qtRemark').value, items };
}
async function quotationSave(e, id, send) {
  if (e) e.preventDefault();
  const body = quotationCollect();
  if (!body.customerId) return toast('请选择客户', 'error');
  if (!body.items.length) return toast('请至少填写一个费用项目', 'error');
  try {
    let rec;
    if (id) rec = await API.put('/quotations/' + id, body);
    else rec = await API.post('/quotations', body);
    if (send && (rec.status === 'draft' || rec.status === 'pending')) await API.post('/quotations/' + rec.id + '/status', { status: 'sent' });
    toast(send ? '报价单已发送' : '报价单已保存');
    go('list/quotations');
  } catch (err) { toast(err.message, 'error'); }
  return false;
}
async function quotationPrint(id) {
  let r; try { r = await API.get('/quotations/' + id); } catch (e) { return toast(e.message, 'error'); }
  const rows = (r.items || []).map((it, i) => `<tr><td>${i + 1}</td><td>${esc(it.name)}</td><td>${it.qty}</td><td style="text-align:right">${fmtMoney(it.unitPrice)}</td><td>${it.cycleDays || '-'}</td><td style="text-align:right">${fmtMoney(it.qty * it.unitPrice)}</td></tr>`).join('');
  showModal('报价单 ' + r.no, `<div style="display:flex;justify-content:space-between;margin-bottom:12px"><div><b>客户：</b>${esc(customerName(r.customerId))}</div><div>${badge(r.status)}　${r.urgency === 'expedited' ? badge('expedited') : ''}</div></div>
    <table><thead><tr><th>#</th><th>项目</th><th>数量</th><th>单价</th><th>周期(工作日)</th><th>小计</th></tr></thead><tbody>${rows}</tbody></table>
    <div style="margin-top:12px;display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:13px">
      <div>费用合计：¥ ${fmtMoney(r.totalAmount)}</div><div>加急费：¥ ${fmtMoney(r.expediteFee)}</div>
      <div>标准周期：${r.cycleDays || '-'} 天 ｜ 交付周期：${r.deliveryDays || '-'} 天</div><div>报价总计：<b style="color:#0f766e">¥ ${fmtMoney(r.grandTotal)}</b></div>
      <div>有效期至：${esc(r.validUntil || '-')}</div></div>
    ${r.remark ? `<div style="margin-top:8px;color:#6b7280">${esc(r.remark)}</div>` : ''}
    <div style="margin-top:14px"><button class="btn secondary" onclick="window.print()">打印 / 另存 PDF</button></div>`);
}

async function showBatteryDynamic(id) {
  let r;
  try { r = await API.get('/batteries/' + id); } catch (e) { toast(e.message, 'error'); return; }
  const d = r.dynamic || {};
  document.body.insertAdjacentHTML('beforeend', `
  <div class="modal-mask" onclick="if(event.target===this)this.remove()">
    <div class="modal" style="width:460px">
      <div class="modal-head"><div class="t">更新动态信息 - ${esc(r.serial)}</div><button class="btn sm secondary" onclick="this.closest('.modal-mask').remove()">关闭</button></div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-item"><label>状态</label><select id="bd_status">
            <option value="in_stock" ${d.status === 'in_stock' ? 'selected' : ''}>在库</option>
            <option value="in_use" ${d.status === 'in_use' ? 'selected' : ''}>使用中</option>
            <option value="recycled" ${d.status === 'recycled' ? 'selected' : ''}>已回收</option>
          </select></div>
          <div class="form-item"><label>健康度 SOH(%)</label><input id="bd_soh" type="number" value="${esc(d.stateOfHealthPct == null ? '' : d.stateOfHealthPct)}" /></div>
          <div class="form-item"><label>电量 SOC(%)</label><input id="bd_soc" type="number" value="${esc(d.stateOfChargePct == null ? '' : d.stateOfChargePct)}" /></div>
          <div class="form-item"><label>循环次数</label><input id="bd_cycles" type="number" value="${esc(d.cycleCount == null ? '' : d.cycleCount)}" /></div>
        </div>
      </div>
      <div class="modal-foot"><button class="btn" onclick="doBatteryDynamic('${id}')">保存</button></div>
    </div>
  </div>`);
}

async function doBatteryDynamic(id) {
  const body = {
    status: document.getElementById('bd_status').value,
    stateOfHealthPct: document.getElementById('bd_soh').value === '' ? null : Number(document.getElementById('bd_soh').value),
    stateOfChargePct: document.getElementById('bd_soc').value === '' ? null : Number(document.getElementById('bd_soc').value),
    cycleCount: document.getElementById('bd_cycles').value === '' ? null : Number(document.getElementById('bd_cycles').value)
  };
  try { await API.put('/batteries/' + id + '/dynamic', body); toast('已更新'); document.querySelector('.modal-mask').remove(); reload(); }
  catch (e) { toast(e.message, 'error'); }
}

/* ============ 个人中心 ============ */
async function profileHtml() {
  const u = API.user || {};
  let c = {};
  try { c = (await API.get('/my/company')) || {}; } catch (e) { c = {}; }
  const companyForm = c.id ? `
    <hr style="margin:16px 0;border:none;border-top:1px solid var(--border)" />
    <form onsubmit="return saveCompany(event)">
      <div class="form-grid">
        <div class="form-item"><label>公司名称</label><input name="name" value="${esc(c.name || '')}" /></div>
        <div class="form-item"><label>公司简称</label><input name="shortName" value="${esc(c.shortName || '')}" placeholder="如 JZTS" /></div>
        <div class="form-item"><label>英文名称</label><input name="enName" value="${esc(c.enName || '')}" placeholder="Dongguan Jizhun Testing Co., Ltd." /></div>
        <div class="form-item"><label>公司代码</label><input name="code" value="${esc(c.code || '')}" /></div>
        <div class="form-item full"><label>地址</label><input name="address" value="${esc(c.address || '')}" /></div>
        <div class="form-item full"><label>英文地址</label><input name="enAddress" value="${esc(c.enAddress || '')}" /></div>
        <div class="form-item"><label>联系人</label><input name="contactName" value="${esc(c.contactName || '')}" /></div>
        <div class="form-item"><label>联系电话</label><input name="contactPhone" value="${esc(c.contactPhone || '')}" /></div>
        <div class="form-item"><label>邮箱</label><input name="email" value="${esc(c.email || '')}" /></div>
        <div class="form-item"><label>Logo 图片地址</label><input name="logoUrl" value="${esc(c.logoUrl || '')}" placeholder="https://…" /></div>
      </div>
      <button class="btn" type="submit">保存公司信息</button>
      <span style="color:#9ca3af;font-size:12px;margin-left:10px">用于报告抬头、公开查询页、符合性声明与报价单</span>
    </form>` : '';
  return `<div class="panel"><div class="panel-head"><div class="title">个人中心</div></div><div class="panel-body">
    <div class="kv">
      <div class="k">账号</div><div class="v">${esc(u.username)}</div>
      <div class="k">角色</div><div class="v">${esc(u.roleName || '平台超级管理员')}</div>
    </div>
    <hr style="margin:16px 0;border:none;border-top:1px solid var(--border)" />
    <form onsubmit="return saveProfile(event)">
      <div class="form-grid">
        <div class="form-item"><label>姓名</label><input name="name" value="${esc(u.name || '')}" /></div>
        <div class="form-item"><label>手机号</label><input name="mobile" value="${esc(u.mobile || '')}" /></div>
        <div class="form-item full"><label>邮箱</label><input name="email" value="${esc(u.email || '')}" /></div>
      </div>
      <button class="btn" type="submit">保存资料</button>
    </form>
    ${companyForm}
    <hr style="margin:16px 0;border:none;border-top:1px solid var(--border)" />
    <form onsubmit="return savePassword(event)">
      <div class="form-grid">
        <div class="form-item"><label>原密码</label><input type="password" name="oldPassword" /></div>
        <div class="form-item"><label>新密码</label><input type="password" name="newPassword" /></div>
      </div>
      <button class="btn secondary" type="submit">修改密码</button>
    </form>
  </div></div>`;
}

async function saveProfile(e) {
  e.preventDefault();
  const body = { name: e.target.name.value, mobile: e.target.mobile.value, email: e.target.email.value };
  try { const u = await API.put('/auth/profile', body); API.user = Object.assign(API.user, u); localStorage.setItem('rs_user', JSON.stringify(API.user)); toast('已保存'); renderShell(); renderView(); }
  catch (err) { toast(err.message, 'error'); }
  return false;
}
async function saveCompany(e) {
  e.preventDefault();
  const f = e.target;
  const body = {};
  ['name', 'shortName', 'enName', 'code', 'address', 'enAddress', 'contactName', 'contactPhone', 'email', 'logoUrl'].forEach((k) => { body[k] = f[k].value; });
  if (!body.name) return toast('请填写公司名称', 'error');
  try { await API.put('/my/company', body); toast('公司信息已保存'); }
  catch (err) { toast(err.message, 'error'); }
  return false;
}
async function savePassword(e) {
  e.preventDefault();
  try { await API.put('/auth/profile/password', { oldPassword: e.target.oldPassword.value, newPassword: e.target.newPassword.value }); toast('密码已修改'); }
  catch (err) { toast(err.message, 'error'); }
  return false;
}

/* ============ 启动 ============ */
window.addEventListener('hashchange', () => {
  if (API.user) { renderShell(); renderView(); } else { renderLogin(); }
});

function boot() {
  if (API.token && API.user) {
    renderShell();
    renderView();
    // 后台刷新用户信息
    API.get('/auth/me').then((u) => { API.user = Object.assign(API.user, u); localStorage.setItem('rs_user', JSON.stringify(API.user)); }).catch(() => {});
  } else {
    renderLogin();
  }
}

boot();
