'use strict';
const db = require('./db');
const util = require('./util');

function seedIfEmpty() {
  if (db.list('users').length > 0) return false;

  const now = util.nowISO();

  // ===== 公司 =====
  const companyA = {
    id: 'co_jizhun', name: '东莞极准检测技术有限公司', code: 'JZTS',
    contactName: '吴经理', contactPhone: '13800000000', address: '广东省东莞市',
    status: 'active', createdAt: now
  };
  const companyB = {
    id: 'co_demo2', name: '示例检测实验室', code: 'DEMO2',
    contactName: '李工', contactPhone: '13900000000', address: '广东省深圳市',
    status: 'active', createdAt: now
  };
  db.coll('companies').push(companyA, companyB);

  // ===== 角色 =====
  const roles = [
    { id: 'role_admin', companyId: companyA.id, name: '管理员', key: 'admin', permissions: ['*'], createdAt: now },
    { id: 'role_engineer', companyId: companyA.id, name: '工程师', key: 'engineer', permissions: ['engineering', 'report', 'battery'], createdAt: now },
    { id: 'role_sales', companyId: companyA.id, name: '销售', key: 'sales', permissions: ['sales', 'engineering'], createdAt: now },
    { id: 'role_finance', companyId: companyA.id, name: '财务', key: 'finance', permissions: ['finance'], createdAt: now }
  ];
  db.coll('roles').push(...roles);

  // ===== 用户 =====
  const users = [
    { id: 'u_super', companyId: null, username: 'admin', name: '平台超级管理员', mobile: '', email: '', passwordHash: util.hashPassword('admin123'), roleId: null, isSuperAdmin: true, status: 'active', createdAt: now },
    { id: 'u_jizhun', companyId: companyA.id, username: 'jizhun', name: '吴经理', mobile: '13800000000', email: 'jizhun@example.com', passwordHash: util.hashPassword('admin123'), roleId: 'role_admin', isSuperAdmin: false, status: 'active', createdAt: now },
    { id: 'u_engineer', companyId: companyA.id, username: 'engineer', name: '张工', mobile: '', email: '', passwordHash: util.hashPassword('123456'), roleId: 'role_engineer', isSuperAdmin: false, status: 'active', createdAt: now },
    { id: 'u_sales', companyId: companyA.id, username: 'sales', name: '王销售', mobile: '', email: '', passwordHash: util.hashPassword('123456'), roleId: 'role_sales', isSuperAdmin: false, status: 'active', createdAt: now }
  ];
  db.coll('users').push(...users);

  // ===== 部门 =====
  db.coll('departments').push(
    { id: 'dep_1', companyId: companyA.id, name: '检测部', parentId: null, createdAt: now },
    { id: 'dep_2', companyId: companyA.id, name: '销售部', parentId: null, createdAt: now },
    { id: 'dep_3', companyId: companyA.id, name: '财务部', parentId: null, createdAt: now }
  );

  // ===== 数据字典 =====
  const dicts = [
    ['report_type', '化学报告', 'chemical'],
    ['report_type', '安规报告', 'safety'],
    ['report_type', 'EMC报告', 'emc'],
    ['report_type', '电池报告', 'battery'],
    ['report_type', '通用报告', 'general'],
    ['report_status', '草稿', 'draft'],
    ['report_status', '待审核', 'pending'],
    ['report_status', '已发布', 'published'],
    ['report_status', '已作废', 'void'],
    ['case_status', '待分配', 'unassigned'],
    ['case_status', '进行中', 'in_progress'],
    ['case_status', '已完成', 'done'],
    ['pay_status', '待收款', 'unpaid'],
    ['pay_status', '已收款', 'paid']
  ].map((x, i) => ({ id: 'dict_' + i, companyId: companyA.id, type: x[0], label: x[1], value: x[2], sort: i, createdAt: now }));
  db.coll('dicts').push(...dicts);

  // ===== 报告类型 =====
  const reportTypes = [
    {
      id: 'rt_general', companyId: companyA.id, code: 'GEN', name: '通用检测报告', category: 'general',
      fields: [
        { key: 'client', label: '委托单位', type: 'text', required: true },
        { key: 'sampleName', label: '样品名称', type: 'text', required: true },
        { key: 'sampleModel', label: '样品型号', type: 'text' },
        { key: 'testItems', label: '检测项目', type: 'textarea' },
        { key: 'testStandard', label: '检测依据', type: 'textarea' },
        { key: 'conclusion', label: '检测结论', type: 'textarea' },
        { key: 'testDate', label: '检测日期', type: 'date' },
        { key: 'signer', label: '授权签字人', type: 'text' }
      ],
      status: 'active', createdAt: now
    },
    {
      id: 'rt_battery', companyId: companyA.id, code: 'BAT', name: '电池检测报告', category: 'battery',
      fields: [
        { key: 'client', label: '委托单位', type: 'text', required: true },
        { key: 'model', label: '电池型号', type: 'text', required: true },
        { key: 'capacity', label: '标称容量', type: 'text' },
        { key: 'voltage', label: '标称电压', type: 'text' },
        { key: 'chemistry', label: '电芯化学体系', type: 'text' },
        { key: 'testItems', label: '检测项目', type: 'textarea' },
        { key: 'standard', label: '判定标准（如 UN38.3）', type: 'text' },
        { key: 'conclusion', label: '检测结论', type: 'textarea' },
        { key: 'testDate', label: '检测日期', type: 'date' },
        { key: 'signer', label: '授权签字人', type: 'text' }
      ],
      status: 'active', createdAt: now
    },
    {
      id: 'rt_safety', companyId: companyA.id, code: 'SAF', name: '安规检测报告', category: 'safety',
      fields: [
        { key: 'client', label: '委托单位', type: 'text', required: true },
        { key: 'sampleName', label: '样品名称', type: 'text' },
        { key: 'sampleModel', label: '型号', type: 'text' },
        { key: 'testItems', label: '检测项目', type: 'textarea' },
        { key: 'conclusion', label: '检测结论', type: 'textarea' },
        { key: 'testDate', label: '检测日期', type: 'date' },
        { key: 'signer', label: '授权签字人', type: 'text' }
      ],
      status: 'active', createdAt: now
    }
  ];
  const typeCost = { rt_general: [5, 1500], rt_battery: [7, 3800], rt_safety: [7, 2800] };
  for (const t of reportTypes) {
    const [cycle, fee] = typeCost[t.id] || [5, 1000];
    t.defaultCycleDays = cycle; t.defaultFee = fee; t.expeditedCycleDays = Math.max(1, Math.ceil(cycle / 2)); t.expeditedFee = Math.round(fee * 1.5);
  }
  db.coll('reportTypes').push(...reportTypes);

  // ===== 客户 / 供应商 =====
  db.coll('customers').push(
    { id: 'cu_1', companyId: companyA.id, name: '深圳市XX电子有限公司', contact: '刘先生', phone: '13500000001', email: 'liu@example.com', address: '深圳市宝安区', remark: '', status: 'active', createdAt: now },
    { id: 'cu_2', companyId: companyA.id, name: '东莞市XX电池科技', contact: '陈女士', phone: '13500000002', email: '', address: '东莞市松山湖', remark: '', status: 'active', createdAt: now }
  );
  db.coll('suppliers').push(
    { id: 'su_1', companyId: companyA.id, name: '第三方检测分包实验室', contact: '赵工', phone: '13600000001', email: '', bank: '中国银行', account: '6217****0001', remark: '', status: 'active', createdAt: now }
  );

  // ===== 产品 =====
  db.coll('products').push(
    { id: 'pr_1', companyId: companyA.id, name: '锂离子电池组', model: 'JZ-LB-18650', category: '电池', spec: '18650 3.7V 2600mAh', unit: '个', remark: '', createdAt: now }
  );

  // ===== 工程案件 =====
  db.coll('cases').push(
    { id: 'case_1', companyId: companyA.id, no: util.bizNo('AJ'), title: '锂离子电池组 UN38.3 检测', customerId: 'cu_2', productId: 'pr_1', status: 'in_progress', priority: 'high', assigneeId: 'u_engineer', deadline: '2026-12-20', remark: '', createdAt: now, updatedAt: now }
  );

  // ===== 报告（含一个可验证的已发布报告）=====
  const qrToken = util.token(16);
  db.coll('reports').push(
    {
      id: 'rep_1', companyId: companyA.id, no: 'JZTS202612090001', title: '锂离子电池组 UN38.3 检测报告',
      typeId: 'rt_battery', customerId: 'cu_2', productId: 'pr_1', caseId: 'case_1', status: 'published',
      data: {
        client: '东莞市XX电池科技', model: 'JZ-LB-18650', capacity: '2600mAh', voltage: '3.7V', chemistry: '锂离子',
        testItems: 'UN38.3 T1-T8 运输安全测试', standard: 'UN38.3', conclusion: '所检项目符合 UN38.3 要求',
        testDate: '2026-12-08', signer: '吴经理'
      },
      qrToken, version: 1, createdAt: now, updatedAt: now, publishedAt: now,
      fee: 3800, cycleDays: 7, dueDate: '2026-12-16', urgency: 'standard', history: [{ at: now, action: 'publish', by: '吴经理' }]
    }
  );

  // ===== 样品 / 报价单 / 合同 / 收款 / 应付 / 发票 / 银行 =====
  db.coll('samples').push({ id: 'sm_1', companyId: companyA.id, no: util.bizNo('YP'), name: '锂电池组样品', customerId: 'cu_2', status: 'received', remark: '', createdAt: now });
  db.coll('quotations').push({
    id: 'qt_1', companyId: companyA.id, no: util.bizNo('BJ'), customerId: 'cu_2', status: 'pending', urgency: 'standard', currency: 'CNY',
    items: [{ name: 'UN38.3 全项（T1-T8）', qty: 1, unitPrice: 5000, cycleDays: 7 }, { name: 'MSDS 编制', qty: 1, unitPrice: 800, cycleDays: 3 }, { name: '运输鉴定书', qty: 1, unitPrice: 1000, cycleDays: 2 }],
    totalAmount: 6800, expediteFee: 0, grandTotal: 6800, cycleDays: 7, deliveryDays: 7, validUntil: '2027-01-08', remark: '标准周期 7 个工作日；加急 4 天，加急费 30%', createdAt: now
  });
  db.coll('contracts').push({ id: 'ct_1', companyId: companyA.id, no: util.bizNo('HT'), customerId: 'cu_2', totalAmount: 6800, status: 'active', remark: '', createdAt: now });
  db.coll('payments').push({ id: 'py_1', companyId: companyA.id, no: util.bizNo('SK'), customerId: 'cu_1', amount: 3200, method: '对公转账', status: 'paid', remark: '', createdAt: now });
  db.coll('payables').push({ id: 'pa_1', companyId: companyA.id, no: util.bizNo('YF'), supplierId: 'su_1', amount: 1500, status: 'unpaid', remark: '分包检测费', createdAt: now });
  db.coll('invoices').push({ id: 'iv_1', companyId: companyA.id, no: util.bizNo('FP'), type: 'out', customerId: 'cu_1', amount: 3200, status: 'issued', remark: '', createdAt: now });
  db.coll('bankAccounts').push({ id: 'ba_1', companyId: companyA.id, bank: '中国银行东莞分行', account: '6217 0000 0000 0001', holder: '东莞极准检测技术有限公司', remark: '基本户', createdAt: now });

  // ===== 电池护照：产品 / 实例 / 模板 / 语言 / 序列号规则 / 电芯 =====
  db.coll('batteryTemplates').push(
    { id: 'bt_1', companyId: companyA.id, name: '欧盟电池护照模板', type: 'passport', config: { layout: 'standard', showDynamic: true }, status: 'active', createdAt: now },
    { id: 'bt_2', companyId: companyA.id, name: '电池二维码标签', type: 'label', config: { size: '40x40', gs1: true }, status: 'active', createdAt: now }
  );
  const EU_LANGS = ['bg', 'cs', 'da', 'de', 'el', 'en', 'es', 'et', 'fi', 'fr', 'ga', 'hr', 'hu', 'is', 'it', 'lt', 'lv', 'mt', 'nl', 'no', 'pl', 'pt', 'ro', 'sk', 'sl', 'sv', 'zh'];
  db.coll('batteryLanguages').push(...EU_LANGS.map((code, i) => ({ id: 'bl_' + (i + 1), companyId: companyA.id, code, name: code.toUpperCase(), enabled: true })));
  // ===== 欧盟电池二维码护照（示例：依据截图标准填写的便携式锂电池组）=====
  db.coll('euPassports').push({
    id: 'eup_demo', companyId: companyA.id, no: 'EU202612090001', productName: '智能电池组', gtin: '09521234567899', serial: 'JZ202612090001', batteryId: 'bat_1', industry: 'battery',
    status: 'draft', version: 1, qrToken: 'eu' + util.token(14), scans: [], history: [],
    data: {
      productName: '智能电池组', industry: 'battery', batteryCategory: 'portable', capacityKwh: 0.0192, rechargeable: 'true', gtin: '09521234567899',
      manufacturerName: '东莞市XX电池科技', manufacturerCountry: 'CN', manufacturerAddress: '广东省东莞市松山湖园区 1 号', importers: 'NordBatt GmbH | DE | Hafenstraße 12, 20457 Hamburg',
      weightKg: 0.45, widthMm: 120, heightMm: 85, depthMm: 45, expectedLifeYears: 10, warrantyYears: 2, productionDate: '2026-12-01',
      cfTotalKg: 45.2, cfMethod: 'ISO 14067:2018', cfProductionKg: 28.1, cfTransportKg: 12.4, cfUseKg: 3.5, cfEolKg: 1.2,
      recycledTotalPct: 23.5, recycledPreConsumerPct: 5.2, recycledPostConsumerPct: 18.3, recyclabilityPct: 92,
      materialRows: '锂 | 2.5 | 智利 | 是 | 否 | 0\n钴 | 12.5 | 刚果（金） | 是 | 否 | 0\n镍 | 18.0 | 印度尼西亚 | 是 | 否 | 0\n石墨 | 22.0 | 中国 | 是 | 否 | 0',
      manufactureCity: '深圳', manufactureCountry: 'CHN', cfClass: 'B', pefVersion: 'PEF v3.1', removableByEndUser: 'no', removableByProfessional: 'yes', sparePartsYears: 5, tools: '十字螺丝刀 PH1',
      chemistry: 'Li-ion NMC', capacityMah: 5000, nominalVoltage: 3.7, maxVoltage: 4.2, minVoltage: 3.0, cellsCount: 96, cathode: 'NMC 811', anode: '石墨', electrolyte: '液体 LiPF6', coContentKg: 36.9, liContentKg: 36.9,
      cycleLife: 1500, rtePct: 95, capacityFadePct: 70, warrantyMonths: 24, recycledCoPct: 16.2, recycledLiPct: 6.2, recycledNiPct: 6.0, recycledPbPct: 0,
      sohThreshold: 80, collectionUrl: 'https://recycle.example.eu/pickup', takeBackUrl: 'https://takeback.example.eu', recyclingInfoUrl: 'https://recycling.example.eu', endUserRole: '避免机械损伤；请遵守使用说明。', prepFacility: '经授权的再利用中心',
      unNumber: 'UN3480', hazardClass: '9', extinguisher: '细水雾、CO2', svhcRows: '钛 | 7440-32-6 | 61000 | 电芯 | 否',
      ceMark: 'yes', reachCompliant: 'yes', rohsCompliant: 'yes', ipRating: 'IP67', thirdPartyCert: 'TUV、UL、Bureau Veritas',
      ewcCode: '16 06 05', recyclingInstructions: '请交由经授权的电池回收商处理，请勿混入生活垃圾。', disposalDisassemblyUrl: 'https://dismantle.example.eu', endUserSeparateNote: '单独分类投放', disposalSafetyNote: '避免短路和高温', symbolMeaningNote: '带叉垃圾桶：不得作为生活垃圾丢弃',
      complianceDocUrl: 'https://doc.example.eu/report.pdf', testReportUrl: 'https://voltcore.eu/test-reports', imageUrls: ''
    },
    createdAt: now, updatedAt: now
  });
  const eup = db.get('euPassports', 'eup_demo');
  eup.completion = require('./eu-passport-schema').completion(eup.data);
  db.coll('serialRules').push({ id: 'sr_1', companyId: companyA.id, name: '电池序列号规则', prefix: 'JZ', format: 'JZ{yyyy}{seq:8}', nextValue: 1, createdAt: now });
  db.coll('cells').push(
    { id: 'cell_1', companyId: companyA.id, model: 'INR18650-26J', chemistry: 'NMC', capacity: 2600, voltage: 3.7, manufacturer: '示例电芯厂', remark: '', createdAt: now }
  );

  const batteryQr = util.token(16);
  db.coll('batteries').push({
    id: 'bat_1', companyId: companyA.id, productId: 'pr_1',
    gtin: '09521234567899', batch: 'LOT20261201', serial: 'JZ202612090001',
    cellModel: 'INR18650-26J', capacity: 2600, voltage: 3.7, weightKg: 0.045, category: 'portable',
    dynamic: { stateOfHealthPct: 98, stateOfChargePct: 60, cycleCount: 12, status: 'in_use', lastStatusUpdate: now, events: [] },
    qrToken: batteryQr, status: 'active', createdAt: now, updatedAt: now
  });
  db.coll('batteryBatches').push({ id: 'bb_1', companyId: companyA.id, productId: 'pr_1', name: '202612-第一批', serialStart: 'JZ202612090001', serialEnd: 'JZ202612091000', qty: 1000, createdAt: now });

  // ===== 单号配置 / 流程配置 / 平台模板 / 审计日志 =====
  db.coll('numberConfigs').push(
    { id: 'nc_1', companyId: companyA.id, bizType: 'report', prefix: 'JZTS', format: 'JZTS{yyyy}{mm}{dd}{seq:4}', nextValue: 2, createdAt: now },
    { id: 'nc_2', companyId: companyA.id, bizType: 'case', prefix: 'AJ', format: 'AJ{yyyy}{mm}{dd}{seq:4}', nextValue: 2, createdAt: now }
  );
  db.coll('processConfigs').push({ id: 'pc_1', companyId: companyA.id, typeId: 'rt_battery', name: '电池报告标准流程', steps: ['接样登记', '检测', '审核', '签发', '发放'], createdAt: now });
  db.coll('reportTemplates').push({
    id: 'pt_1', companyId: null, scope: 'platform', name: '平台通用报告模板', typeId: 'rt_general',
    config: { paper: 'A4', header: '检测报告', footer: '报告编号 / 页码', logo: '' }, status: 'published', createdAt: now
  });
  db.coll('auditLogs').push({ id: 'log_1', companyId: companyA.id, userId: 'u_jizhun', action: 'login', detail: '登录系统', ip: '127.0.0.1', createdAt: now });

  db.persist(Object.keys(db.all()));
  return true;
}

// 旧库升级：为缺少「费用/周期」字段的报告类型补齐默认值（不影响已设置的值）
function migrateDefaults() {
  const touched = new Set();
  const typeCost = { rt_general: [5, 1500], rt_battery: [7, 3800], rt_safety: [7, 2800], general: [5, 1500], battery: [7, 3800], safety: [7, 2800] };
  for (const t of db.list('reportTypes')) {
    if (t.defaultFee != null && t.defaultCycleDays != null) continue;
    const [cycle, fee] = typeCost[t.id] || typeCost[t.category] || [5, 1000];
    t.defaultCycleDays = cycle; t.defaultFee = fee;
    t.expeditedCycleDays = Math.max(1, Math.ceil(cycle / 2)); t.expeditedFee = Math.round(fee * 1.5);
    touched.add('reportTypes');
  }
  const now = util.nowISO();
  // 历史数据补状态（早期版本新增时未带默认状态）
  for (const col of ['quotations', 'contracts', 'invoices']) {
    for (const r of db.list(col)) {
      if (!r.status) { r.status = 'draft'; touched.add(col); }
    }
  }
  // 每家公司补齐：单号规则（报价单 / 欧盟护照）+ 常用业务报告类型
  for (const c of db.list('companies')) {
    const cfgs = db.list('numberConfigs').filter((x) => x.companyId === c.id);
    const ensureNo = (bizType, format) => {
      if (cfgs.some((x) => x.bizType === bizType || x.bizType === bizKeyOf(bizType))) return;
      db.coll('numberConfigs').push({ id: util.uid('nc'), companyId: c.id, bizType, prefix: format.slice(0, 2), format, nextValue: 1, createdAt: now });
      touched.add('numberConfigs');
    };
    ensureNo('quotation', 'BJ{yyyy}{mm}{dd}{seq:4}');
    ensureNo('euPassport', 'EU{yyyy}{mm}{dd}{seq:4}');
    ensureNo('case', 'AJ{yyyy}{mm}{dd}{seq:4}');
    ensureNo('report', (c.code || 'JZTS') + '{yyyy}{mm}{dd}{seq:4}');
    const types = db.list('reportTypes').filter((x) => x.companyId === c.id);
    const F = (key, label, required, type) => Object.assign({ key, label, type: type || 'text' }, required ? { required: true } : {});
    const biz = [
      { code: 'UN38', name: 'UN38.3 运输测试报告', category: 'battery', cycle: 7, fee: 5000, fields: [F('client', '委托单位', 1), F('sampleName', '样品名称', 1), F('model', '电池型号', 1), F('batteryType', '电池类型（锂离子/锂金属/镍氢等）'), F('testItems', '检测项目（T1–T8 及可选项目）', 0, 'textarea'), F('standard', '判定依据（UN Manual of Tests and Criteria, ST/SG/AC.10/11/Rev.7 §38.3）'), F('conclusion', '检测结论', 1, 'textarea'), F('testDate', '检测日期', 0, 'date'), F('signer', '授权签字人')] },
      { code: 'MSDS', name: 'MSDS 化学品安全技术说明书', category: 'general', cycle: 3, fee: 800, fields: [F('client', '委托单位', 1), F('productName', '产品名称', 1), F('model', '产品型号'), F('composition', '成分/组分信息', 0, 'textarea'), F('unNumber', 'UN 编号'), F('hazardClass', '危险类别'), F('sections', '包含章节（第 1–16 节）', 0, 'textarea'), F('standard', '编制依据（GB/T 16483、REACH Annex II、29 CFR 1910.1200）'), F('conclusion', '结论', 0, 'textarea'), F('testDate', '签发日期', 0, 'date'), F('signer', '编制人')] },
      { code: 'TRA', name: '运输鉴定书', category: 'battery', cycle: 2, fee: 1000, fields: [F('client', '委托单位', 1), F('sampleName', '样品名称', 1), F('model', '型号', 1), F('packaging', '包装说明（PI 965/966/967/968/969/970 等）'), F('unNumber', 'UN 编号'), F('transportClass', '运输类别/包装等级'), F('conclusion', '鉴定结论', 1, 'textarea'), F('testDate', '鉴定日期', 0, 'date'), F('signer', '授权签字人')] }
    ];
    for (const b of biz) {
      if (types.some((t) => t.code === b.code)) continue;
      db.coll('reportTypes').push({
        id: util.uid('rt'), companyId: c.id, code: b.code, name: b.name, category: b.category, fields: b.fields,
        defaultCycleDays: b.cycle, defaultFee: b.fee, expeditedCycleDays: Math.max(1, Math.ceil(b.cycle / 2)), expeditedFee: Math.round(b.fee * 1.5),
        status: 'active', createdAt: now
      });
      touched.add('reportTypes');
    }
  }
  if (touched.size) db.persist([...touched]).catch(() => {});
  return touched.size > 0;
}
const bizKeyOf = (t) => ({ quotation: 'BJ', euPassport: 'EU', case: 'AJ', report: 'BG' }[t] || t);

module.exports = { seedIfEmpty, migrateDefaults };
