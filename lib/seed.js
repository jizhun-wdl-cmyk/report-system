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
      qrToken, version: 1, createdAt: now, updatedAt: now, publishedAt: now
    }
  );

  // ===== 样品 / 报价单 / 合同 / 收款 / 应付 / 发票 / 银行 =====
  db.coll('samples').push({ id: 'sm_1', companyId: companyA.id, no: util.bizNo('YP'), name: '锂电池组样品', customerId: 'cu_2', status: 'received', remark: '', createdAt: now });
  db.coll('quotations').push({ id: 'qt_1', companyId: companyA.id, no: util.bizNo('BJ'), customerId: 'cu_2', totalAmount: 6800, status: 'pending', remark: 'UN38.3 全项', createdAt: now });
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
  db.coll('batteryLanguages').push(
    { id: 'bl_1', companyId: companyA.id, code: 'en', name: 'English', enabled: true },
    { id: 'bl_2', companyId: companyA.id, code: 'de', name: 'Deutsch', enabled: true },
    { id: 'bl_3', companyId: companyA.id, code: 'fr', name: 'Français', enabled: true },
    { id: 'bl_4', companyId: companyA.id, code: 'zh', name: '中文', enabled: true }
  );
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

module.exports = { seedIfEmpty };
