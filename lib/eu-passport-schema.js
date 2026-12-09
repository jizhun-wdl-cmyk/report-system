'use strict';
/*
 * 欧盟电池数字产品护照 —— 数据标准
 * 依据：ESPR (EU) 2024/1781 第13条第6款(B) + 附件XIII；电池条例 (EU) 2023/1542 第7条、第77条；关键原材料法案 (EU) 2024/1252；REACH/RoHS。
 * 说明：本标准用于数据采集与二维码护照展示，是合规辅助工具，不替代欧盟官方登记册（DPP Registry）的注册与授权代表流程。
 */

const COUNTRY_OPTIONS = [['CN', '中国 (CN)'], ['DE', '德国 (DE)'], ['FR', '法国 (FR)'], ['NL', '荷兰 (NL)'], ['IT', '意大利 (IT)'], ['ES', '西班牙 (ES)'], ['PL', '波兰 (PL)'], ['BE', '比利时 (BE)'], ['SE', '瑞典 (SE)'], ['JP', '日本 (JP)'], ['KR', '韩国 (KR)'], ['US', '美国 (US)'], ['OTHER', '其他']];
const YESNO = [['true', '是'], ['false', '否']];
const MARK_YESNO = [['yes', '是'], ['no', '否'], ['na', '不适用']];

// 字段类型：text / number / date / select / textarea / url / table
const SECTIONS = [
  {
    id: 'ident', title: '产品标识', en: 'Product identification', ref: 'ESPR (EU) 2024/1781 Art. 7 · Annex I', req: 5,
    hint: '电池类别和容量决定后续哪些字段为必填。超过 2 kWh 的工业电池必须提供电池护照（电池条例第77条第1款）。',
    fields: [
      { k: 'productName', label: '产品名称', en: 'Product name', type: 'text', req: true },
      { k: 'industry', label: '行业', en: 'Industry', type: 'select', req: true, options: [['battery', '电池'], ['electronics', '电子产品'], ['textile', '纺织品'], ['tyre', '轮胎'], ['furniture', '家具'], ['construction', '建筑'], ['chemical', '化学品'], ['toy', '玩具']] },
      { k: 'batteryCategory', label: '电池类别', en: 'Battery category', type: 'select', req: true, options: [['portable', '便携式 — 通用型（AA/AAA…）'], ['portable_gen', '便携式 — 通用型'], ['lmt', 'LMT（轻型交通工具 — 电动自行车/滑板车）'], ['sli', 'SLI（启动/照明/点火 — 汽车12V）'], ['industrial', '工业（>5kg，含固定式储能）'], ['ev', '电动汽车（动力电池）']] },
      { k: 'capacityKwh', label: '容量 (kWh)', en: 'Capacity (kWh)', type: 'number', req: true, hint: '超过 2 kWh 的工业电池需要电池护照（第77条第1款）' },
      { k: 'rechargeable', label: '可充电', en: 'Rechargeable', type: 'select', options: YESNO },
      { k: 'gtin', label: '标识符 (GTIN-14)', en: 'Identifier (GTIN-14)', type: 'text', req: true, hint: '14 位全球贸易项目代码' },
      { k: 'modelIdentifier', label: '型号', en: 'Model identifier', type: 'text', hint: '登记欧盟登记册时，型号与批次号须成对填写' },
      { k: 'batchNumber', label: '批次号', en: 'Batch number', type: 'text' },
      { k: 'additionalIds', label: '其他标识符', en: 'Additional identifiers', type: 'text', hint: '如批次号、SKU' }
    ]
  },
  {
    id: 'maker', title: '制造商与进口商', en: 'Manufacturer and importers', ref: 'ESPR (EU) 2024/1781 Art. 7(2)(a) · Battery Regulation (EU) 2023/1542 Art. 38', req: 3,
    hint: '制造商位于欧盟境外时，至少需要填写一个进口商（经济运营商）。',
    fields: [
      { k: 'manufacturerName', label: '制造商名称', en: 'Manufacturer name', type: 'text', req: true },
      { k: 'manufacturerCountry', label: '制造商所在国家', en: 'Manufacturer country', type: 'select', req: true, options: COUNTRY_OPTIONS },
      { k: 'manufacturerAddress', label: '制造商地址', en: 'Manufacturer address', type: 'textarea', req: true },
      { k: 'manufacturerWebsite', label: '制造商网址', en: 'Manufacturer website', type: 'url', hint: '登记欧盟登记册必填（网址与邮箱至少一项）' },
      { k: 'manufacturerEmail', label: '制造商邮箱', en: 'Manufacturer email', type: 'text', hint: '登记欧盟登记册必填（网址与邮箱至少一项）' },
      { k: 'importers', label: '进口商（每行：名称 | 国家 | 地址）', en: 'Importers', type: 'textarea', hint: '制造商不在欧盟时至少填写一个' },
      { k: 'euRepresentative', label: '欧盟授权代表', en: 'EU authorised representative', type: 'text' }
    ]
  },
  {
    id: 'specs', title: '产品规格', en: 'Product specifications', req: 0,
    hint: '面向消费者的自由格式信息，例如：机芯 | 口径4131 计时码表。每行一条，最多 40 条。',
    fields: [{ k: 'specRows', label: '规格行（每行：名称 | 值）', en: 'Specification rows', type: 'textarea' }]
  },
  {
    id: 'physical', title: '产品物理信息', en: 'Physical information', ref: 'ESPR (EU) 2024/1781 Art. 7', req: 2,
    fields: [
      { k: 'weightKg', label: '重量 (kg)', en: 'Weight (kg)', type: 'number', req: true },
      { k: 'widthMm', label: '宽度 (毫米)', en: 'Width (mm)', type: 'number' },
      { k: 'heightMm', label: '高度 (mm)', en: 'Height (mm)', type: 'number' },
      { k: 'depthMm', label: '深度 (mm)', en: 'Depth (mm)', type: 'number' },
      { k: 'expectedLifeYears', label: '预期使用寿命 (年)', en: 'Expected lifetime (years)', type: 'number' },
      { k: 'warrantyYears', label: '保修期 (年)', en: 'Warranty (years)', type: 'number' },
      { k: 'productionDate', label: '生产日期', en: 'Production date', type: 'date', req: true },
      { k: 'validUntil', label: '有效期至', en: 'Valid until', type: 'date' }
    ]
  },
  {
    id: 'carbon', title: '碳足迹', en: 'Carbon footprint', ref: 'Battery Regulation (EU) 2023/1542 Art. 7', req: 0,
    hint: '电动汽车、LMT、容量大于 2 kWh 的工业电池需要碳足迹声明。各类别生命周期碳足迹最大阈值以欧盟授权法案为准。',
    fields: [
      { k: 'cfTotalKg', label: '二氧化碳当量总量 (kg)', en: 'Total carbon footprint (kg CO2e)', type: 'number', hint: '电池按每 kWh 碳足迹申报' },
      { k: 'cfMethod', label: '核算方法', en: 'Method', type: 'text', hint: 'e.g. ISO 14067:2018' },
      { k: 'cfProductionKg', label: '生产阶段 (kg CO2)', en: 'Production stage', type: 'number' },
      { k: 'cfTransportKg', label: '运输阶段 (kg CO2)', en: 'Transport stage', type: 'number' },
      { k: 'cfUseKg', label: '使用阶段 (kg CO2)', en: 'Use stage', type: 'number' },
      { k: 'cfEolKg', label: '报废阶段 (kg CO2)', en: 'End-of-life stage', type: 'number' },
      { k: 'epdUrl', label: 'EPD 声明 URL', en: 'EPD URL', type: 'url' }
    ]
  },
  {
    id: 'recycled', title: '回收含量', en: 'Recycled content', ref: 'Battery Regulation (EU) 2023/1542 Art. 8', req: 0,
    hint: '2031 年电池目标：钴 ≥16%、锂 ≥6%、镍 ≥6%、铅 ≥85%。工业电池超过 2 千瓦时和电动汽车须按规定申报回收成分。',
    fields: [
      { k: 'recycledTotalPct', label: '再生材料总含量 (%)', en: 'Recycled material total (%)', type: 'number' },
      { k: 'recycledPreConsumerPct', label: '消费前再生材料 (%)', en: 'Pre-consumer recycled (%)', type: 'number' },
      { k: 'recycledPostConsumerPct', label: '消费后再生材料 (%)', en: 'Post-consumer recycled (%)', type: 'number' },
      { k: 'renewablePct', label: '可再生材料含量 (%)', en: 'Renewable material (%)', type: 'number' },
      { k: 'recyclabilityPct', label: '可回收率 (%)', en: 'Recyclability (%)', type: 'number' }
    ]
  },
  {
    id: 'materials', title: '材料组成', en: 'Material composition', ref: 'ESPR (EU) 2024/1781 Art. 7(5) · Critical Raw Materials Act (EU) 2024/1252', req: 1,
    hint: '申报所有重量占比 >0.1% 的材料。关键原材料（CRM）必须填写原产国。每行：材料名称 | 比例% | 原产国 | CRM(是/否) | 回收(是/否) | 回收%',
    fields: [{ k: 'materialRows', label: '材料清单', en: 'Material list', type: 'textarea', req: true, rows: 5, placeholder: '锂 | 2.5 | 智利 | 是 | 否 | 0' }]
  },
  {
    id: 'batteryClass', title: '电池分类和合规性（第3、7、11条）', en: 'Battery classification and compliance (Art. 3, 7, 11)', req: 2,
    hint: '电池类别和容量在「产品标识」中填写，它们决定此处哪些字段为必填。可拆卸性和可更换性自 2027 年 2 月 18 日起适用。',
    fields: [
      { k: 'cfClass', label: '碳足迹等级', en: 'Carbon footprint class', type: 'select', options: [['', '— 请选择 —'], ['A', 'A（最佳）'], ['B', 'B'], ['C', 'C'], ['D', 'D'], ['E', 'E'], ['F', 'F'], ['G', 'G（最差）']] },
      { k: 'cfTotalPerUnit', label: '总碳足迹（千克 CO2 当量/单位生命周期）', en: 'Total carbon footprint (kg CO2e per unit)', type: 'number' },
      { k: 'manufactureCity', label: '制造地点 — 城市', en: 'Manufacturing place — city', type: 'text', req: true },
      { k: 'manufactureCountry', label: '制造国家（ISO 3166 alpha-3）', en: 'Manufacturing country (ISO 3166 alpha-3)', type: 'text', req: true, hint: '如 CHN、DEU' },
      { k: 'pefVersion', label: 'PEF 方法版本', en: 'PEF method version', type: 'text' },
      { k: 'removableByEndUser', label: '最终用户可拆卸', en: 'Removable by end user', type: 'select', options: [['', '— 请选择 —'], ['yes', '是'], ['no', '否'], ['na', '无需专用工具']] },
      { k: 'removableByProfessional', label: '独立专业人员可拆卸', en: 'Removable by independent professional', type: 'select', options: [['', '— 请选择 —'], ['yes', '是'], ['no', '否']] },
      { k: 'sparePartsYears', label: '备用电池可用（年）', en: 'Spare batteries available (years)', type: 'number' },
      { k: 'tools', label: '拆卸所需工具', en: 'Tools required', type: 'text' },
      { k: 'exemptionReason', label: '豁免原因', en: 'Exemption reason', type: 'textarea' },
      { k: 'disassemblyUrl', label: '拆卸说明网址', en: 'Disassembly instructions URL', type: 'url' }
    ]
  },
  {
    id: 'battery', title: '电池数据', en: 'Battery data', req: 10,
    hint: '自 2027 年 2 月 18 日起，所有 LMT 电池、每块容量大于 2 kWh 的工业电池以及每块电动汽车电池都必须拥有电池护照（第77条第1款），并可独立二维码访问。',
    fields: [
      { k: 'chemistry', label: '电化学体系', en: 'Electrochemistry', type: 'select', req: true, hint: '登记欧盟登记册须选择欧盟官方词汇中的体系（前 10 项）', options: [['', '— 请选择 —'], ['Li-ion NMC', '锂离子 NMC'], ['Li-ion LFP', '锂离子 LFP'], ['Li-ion LCO', '锂离子 LCO'], ['Li-ion NCA', '锂离子 NCA'], ['Li-ion LMO', '锂离子 LMO'], ['Li-metal', '锂金属'], ['NiMH', '镍氢'], ['NiCd', '镍镉'], ['Lead-acid', '铅酸'], ['Sodium-ion', '钠离子'], ['Li-ion LTO', '锂钛氧 LTO'], ['Other', '其他']] },
      { k: 'capacityMah', label: '容量 (mAh)', en: 'Capacity (mAh)', type: 'number', req: true, hint: '适用于小型电池' },
      { k: 'nominalVoltage', label: '标称电压 (V)', en: 'Nominal voltage (V)', type: 'number', req: true },
      { k: 'maxVoltage', label: '最大电压 (V)', en: 'Maximum voltage (V)', type: 'number' },
      { k: 'minVoltage', label: '最小电压 (V)', en: 'Minimum voltage (V)', type: 'number' },
      { k: 'tempRefC', label: '电压参考温度 (°C)', en: 'Reference temperature (°C)', type: 'number' },
      { k: 'minTempC', label: '最低工作温度 (°C)', en: 'Minimum operating temperature', type: 'number' },
      { k: 'maxTempC', label: '最高工作温度 (°C)', en: 'Maximum operating temperature', type: 'number' },
      { k: 'storageMinC', label: '最低存储温度 (°C)', en: 'Minimum storage temperature', type: 'number' },
      { k: 'storageMaxC', label: '最高存储温度 (°C)', en: 'Maximum storage temperature', type: 'number' },
      { k: 'tempRangeTest', label: '存储温度范围测试（方法/标准）', en: 'Storage temperature range test', type: 'text', hint: '登记欧盟登记册时写入护照，如 IEC 62660-1' },
      { k: 'cellsCount', label: '电芯数量', en: 'Number of cells', type: 'number', req: true },
      { k: 'cathode', label: '正极材料', en: 'Cathode material', type: 'text', req: true },
      { k: 'anode', label: '负极材料', en: 'Anode material', type: 'text' },
      { k: 'electrolyte', label: '电解质类型', en: 'Electrolyte type', type: 'text' },
      { k: 'liContentKg', label: '锂含量 (千克)', en: 'Lithium content (kg)', type: 'number' },
      { k: 'coContentKg', label: '钴含量 (千克)', en: 'Cobalt content (kg)', type: 'number', req: true },
      { k: 'niContentKg', label: '镍含量 (千克)', en: 'Nickel content (kg)', type: 'number' },
      { k: 'mnContentKg', label: '锰含量 (千克)', en: 'Manganese content (kg)', type: 'number' },
      { k: 'internalResistance', label: '内阻 (mΩ)', en: 'Internal resistance (mΩ)', type: 'number', hint: '整块电池的内阻（登记册：电池内阻）' },
      { k: 'cellResistanceMohm', label: '电芯内阻 (mΩ)', en: 'Cell internal resistance (mΩ)', type: 'number', hint: '登记欧盟登记册必填；未填时按「电池内阻 ÷ 电芯数量」估算' },
      { k: 'powerW', label: '原始功率 (W)', en: 'Original power capability (W)', type: 'number', hint: '登记欧盟登记册必填' },
      { k: 'powerLimitW', label: '功率上限 (W)', en: 'Power limit (W)', type: 'number', hint: '登记欧盟登记册必填；无单独限值时可填与原始功率相同' },
      { k: 'selfDischargePct', label: '自放电 (%/月)', en: 'Self-discharge (%/month)', type: 'number' },
      { k: 'refChargeRate', label: '参考 C 倍率', en: 'Reference C-rate', type: 'text' },
      { k: 'refDischargeRate', label: '放电 C 倍率（可选）', en: 'Discharge C-rate', type: 'text' },
      { k: 'hazardousSymbols', label: '锡和化学符号标识（第13(5)条）', en: 'Hazardous substance symbols', type: 'text' },
      { k: 'collectionSymbol', label: '电池上显示的分类收集符号（第13(4)条）', en: 'Collection symbol', type: 'select', options: [['', '— 请选择 —'], ['yes', '已标示'], ['no', '未标示']] },
      { k: 'testReportUrl', label: '检测报告 URL', en: 'Test report URL', type: 'url', req: true },
      { k: 'avgDurationTest', label: '最低平均使用时长（不可充电电池）', en: 'Minimum average duration test', type: 'text' }
    ]
  },
  {
    id: 'performance', title: '电池条例 2023/1542 — 附件XIII §1 性能与耐久性', en: 'Annex XIII §1 Performance and durability', req: 2,
    fields: [
      { k: 'cycleLife', label: '循环寿命（次）', en: 'Cycle life', type: 'number', req: true },
      { k: 'cycleLifeTest', label: '循环寿命参考测试（方法/标准）', en: 'Cycle life reference test', type: 'text', hint: '登记欧盟登记册时写入护照，如 IEC 62660-1；未填则写「由制造商声明」' },
      { k: 'rtePct', label: '往返效率 (%)', en: 'Round-trip efficiency (%)', type: 'number', req: true },
      { k: 'capacityFadePct', label: '容量衰减值 (%)', en: 'Capacity fade (%)', type: 'number' },
      { k: 'warrantyMonths', label: '商业保修期 (月)', en: 'Commercial warranty (months)', type: 'number' },
      { k: 'rte50Pct', label: '50% 寿命时的 RTE (%)', en: 'RTE at 50% lifetime (%)', type: 'number' }
    ]
  },
  {
    id: 'composition', title: '电池条例 2023/1542 — 附件XIII §2 组成', en: 'Annex XIII §2 Composition', req: 0,
    fields: [
      { k: 'batteryWeightKg', label: '电池重量 (kg，仅电芯，不含包装)', en: 'Battery weight (kg, cells only)', type: 'number' }
    ]
  },
  {
    id: 'crm', title: '电池条例 2023/1542 — 附件XIII §3 关键原材料（CRM 法案 2024/1252）', en: 'Annex XIII §3 Critical raw materials', req: 0,
    hint: 'CRM 法案 2024/1252 附录中的关键原材料，请与「材料组成」中的 CRM 标记保持一致。',
    fields: [{ k: 'crmNote', label: '关键原材料说明', en: 'Critical raw materials note', type: 'textarea' }]
  },
  {
    id: 'cfLca', title: '电池条例 2023/1542 — 附件XIII §4 碳足迹生命周期（千克二氧化碳/千瓦时）', en: 'Annex XIII §4 Carbon footprint per kWh', req: 0,
    fields: [
      { k: 'cfPerKwhProduction', label: '生产阶段 (kg CO2e/kWh)', en: 'Production (kg CO2e/kWh)', type: 'number' },
      { k: 'cfPerKwhTotal', label: '生命周期总量 (kg CO2e/kWh)', en: 'Lifecycle total (kg CO2e/kWh)', type: 'number' }
    ]
  },
  {
    id: 'recycledVerify', title: '电池条例 2023/1542 — 附件XIII §5 再生成分验证', en: 'Annex XIII §5 Recycled content verification', req: 0,
    fields: [
      { k: 'recycledLiPct', label: '再生锂 (%)', en: 'Recycled lithium (%)', type: 'number', hint: '2031 年 8 月 18 日起 ≥6%' },
      { k: 'recycledCoPct', label: '再生钴 (%)', en: 'Recycled cobalt (%)', type: 'number', req: true, hint: '2031 年 8 月 18 日起 ≥16%' },
      { k: 'recycledNiPct', label: '再生镍 (%)', en: 'Recycled nickel (%)', type: 'number', hint: '2031 年起 ≥6%' },
      { k: 'recycledPbPct', label: '再生铅 (%)', en: 'Recycled lead (%)', type: 'number', hint: '2031 年起 ≥85%' }
    ]
  },
  {
    id: 'eol2', title: '电池条例 2023/1542 — 附件XIII §6 生命终结与第二寿命', en: 'Annex XIII §6 End of life and second life', req: 6,
    fields: [
      { k: 'sohThreshold', label: '第二生命的 SoH 阈值百分比', en: 'SoH threshold for second life (%)', type: 'number', req: true, hint: '通常为 70-80%' },
      { k: 'collectionUrl', label: '收藏 / 取货网址', en: 'Collection / pickup URL', type: 'url', req: true },
      { k: 'takeBackUrl', label: '回收点（第74(1)(c)条）', en: 'Take-back point URL', type: 'url', req: true },
      { k: 'recyclingInfoUrl', label: '回收信息网址', en: 'Recycling information URL', type: 'url', req: true },
      { k: 'repurposingUrl', label: '再制造 / 再利用 URL', en: 'Repurposing URL', type: 'url' },
      { k: 'endUserRole', label: '终端用户在废物预防中的作用', en: 'Role of end users in waste prevention', type: 'text', req: true },
      { k: 'prepFacility', label: '再利用准备设施', en: 'Preparing for re-use facility', type: 'text', req: true },
      { k: 'repurposeFacility', label: '改作其他准备设施', en: 'Repurposing facility', type: 'text' }
    ]
  },
  {
    id: 'safety', title: '电池条例 2023/1542 — 附件XIII §7 安全', en: 'Annex XIII §7 Safety', req: 0,
    fields: [
      { k: 'unNumber', label: '联合国编号', en: 'UN number', type: 'text' },
      { k: 'hazardClass', label: '危险品类', en: 'Hazard class', type: 'text' },
      { k: 'extinguisher', label: '灭火剂', en: 'Extinguishing agent', type: 'text' },
      { k: 'supplyChainUrl', label: '供应链尽职调查 URL', en: 'Supply chain due diligence URL', type: 'url' },
      { k: 'dismantlingSteps', label: '拆卸说明（仅限专业人员）', en: 'Dismantling instructions', type: 'textarea' }
    ]
  },
  {
    id: 'svhc', title: '关注物质（SVHC）', en: 'Substances of very high concern (SVHC)', ref: 'REACH (EC) 1907/2006 Art. 33', req: 0,
    hint: '强制性申报阈值：每种物质 >0.1%（质量分数，1000 ppm）。SVHC = 高度关注物质（ECHA 候选清单）。',
    fields: [{ k: 'svhcRows', label: '物质清单（每行：物质名称 | CAS 编号 | 浓度 ppm | 在产品中的位置 | SVHC）', en: 'SVHC list', type: 'textarea', rows: 4, placeholder: '钛 | 7440-32-6 | 61000 | 电芯 | 否' }]
  },
  {
    id: 'compliance', title: '合规与认证', en: 'Compliance and certification', ref: 'CE marking · REACH (EC) 1907/2006 · RoHS 2011/65/EU · ESPR (EU) 2024/1781', req: 2,
    fields: [
      { k: 'ceMark', label: 'CE 标志', en: 'CE marking', type: 'select', req: true, options: [['', '— 未填写 —'], ['yes', '已加贴'], ['no', '未加贴'], ['na', '不适用']] },
      { k: 'reachCompliant', label: '符合 REACH', en: 'REACH compliant', type: 'select', req: true, options: [['', '— 未填写 —'], ['yes', '是'], ['no', '否'], ['na', '不适用']] },
      { k: 'rohsCompliant', label: '符合 RoHS', en: 'RoHS compliant', type: 'select', options: [['', '— 未填写 —'], ['yes', '是'], ['no', '否'], ['na', '不适用']] },
      { k: 'energyClass', label: '能效等级', en: 'Energy efficiency class', type: 'text' },
      { k: 'energyUseKwhYear', label: '能耗 (kWh/年)', en: 'Energy use (kWh/year)', type: 'number' },
      { k: 'ipRating', label: 'IP 防护等级', en: 'IP rating', type: 'text' },
      { k: 'thirdPartyCert', label: '第三方认证', en: 'Third-party certification', type: 'text' }
    ]
  },
  {
    id: 'packaging', title: '产品包装', en: 'Product packaging', req: 0,
    fields: [
      { k: 'packagingMaterial', label: '包装材料', en: 'Packaging material', type: 'text' },
      { k: 'packagingRecyclable', label: '包装可回收', en: 'Packaging recyclable', type: 'select', options: [['', '— 请选择 —'], ['yes', '是'], ['no', '否']] }
    ]
  },
  {
    id: 'repair', title: '可修复性', en: 'Repairability', req: 0,
    fields: [
      { k: 'repairManualUrl', label: '维修手册 URL', en: 'Repair manual URL', type: 'url' },
      { k: 'repairNetworkUrl', label: '维修网络 URL', en: 'Repair network URL', type: 'url' },
      { k: 'sparePartsUrl', label: '备件 URL', en: 'Spare parts URL', type: 'url' },
      { k: 'repairDisassemblyUrl', label: '拆解说明 URL', en: 'Disassembly URL', type: 'url' }
    ]
  },
  {
    id: 'disposal', title: '报废处理', en: 'End-of-life handling', ref: 'ESPR (EU) 2024/1781 Art. 7(6)(f) · Waste Framework Directive 2008/98/EC', req: 5,
    hint: '面向终端用户的废弃物信息：除已为同类电池以实物说明的所有语言版本外，还需提供本护照语言版本。',
    fields: [
      { k: 'ewcCode', label: '欧盟废弃物代码（EWC）', en: 'European waste code (EWC)', type: 'text' },
      { k: 'depositScheme', label: '纳入押金返还计划', en: 'Deposit-return scheme', type: 'select', options: [['', '— 请选择 —'], ['yes', '是'], ['no', '否']] },
      { k: 'recyclingInstructions', label: '回收说明', en: 'Recycling instructions', type: 'textarea', req: true, hint: '请交由经授权的电池回收商处理，请勿混入生活垃圾。' },
      { k: 'disposalDisassemblyUrl', label: '拆解说明 URL', en: 'Disassembly URL', type: 'url', req: true },
      { k: 'endUserSeparateNote', label: '终端用户在分类收集中的作用 — 补充', en: 'Role of end users in separate collection', type: 'textarea', req: true },
      { k: 'disposalSafetyNote', label: '废电池处理安全说明 — 补充', en: 'Safety note for waste battery handling', type: 'textarea', req: true },
      { k: 'symbolMeaningNote', label: '标签和符号的含义 — 补充', en: 'Meaning of labels and symbols', type: 'textarea', req: true },
      { k: 'substanceImpactNote', label: '本电池所含物质的影响 — 补充', en: 'Impact of substances contained', type: 'textarea' }
    ]
  },
  {
    id: 'gallery', title: '产品图库', en: 'Product gallery', req: 0,
    hint: '面向消费者的图片显示在公共护照查看器中，每个产品最多 12 张，每张 10 MB，JPEG / PNG / WebP / GIF。第一张图片将作为主图。',
    fields: [{ k: 'imageUrls', label: '图片 URL（每行一个，第一张为主图）', en: 'Image URLs', type: 'textarea', rows: 3 }]
  },
  {
    id: 'files', title: '文件与链接', en: 'Files and links', req: 1,
    hint: '符合性声明以文件形式上传；合规检查查找的是该文件，而不是自行声明的勾选标记。',
    fields: [
      { k: 'complianceDocUrl', label: '符合性声明（DoC）', en: 'Declaration of conformity (DoC)', type: 'url', req: true },
      { k: 'techFileUrl', label: '技术文件', en: 'Technical file', type: 'url' },
      { k: 'manualUrl', label: '用户手册', en: 'User manual', type: 'url' },
      { k: 'safetyDocUrl', label: '安全说明', en: 'Safety instructions', type: 'url' },
      { k: 'datasheetUrl', label: '产品数据表', en: 'Datasheet', type: 'url' },
      { k: 'energyLabelUrl', label: '能效标签', en: 'Energy label', type: 'url' },
      { k: 'otherDocs', label: '其他文档（每行：名称 | URL）', en: 'Other documents', type: 'textarea' }
    ]
  }
];

const ALL_FIELDS = {};
for (const s of SECTIONS) for (const f of s.fields) ALL_FIELDS[f.k] = { ...f, section: s.id };

function isFilled(v) {
  return v !== undefined && v !== null && String(v).trim() !== '';
}

// 计算各板块必填完成情况
function completion(data) {
  const per = {};
  let filled = 0, required = 0;
  for (const s of SECTIONS) {
    let f = 0, r = 0;
    for (const fld of s.fields) {
      if (fld.req) {
        r++;
        if (isFilled(data ? data[fld.k] : '')) f++;
      }
    }
    per[s.id] = { filled: f, required: r };
    filled += f; required += r;
  }
  return { filled, required, pct: required ? Math.round((filled / required) * 100) : 100, per };
}

// 公开展示用的扁平键值（跳过空值与内部字段）
function publicValues(data) {
  const out = {};
  if (!data) return out;
  for (const s of SECTIONS) for (const fld of s.fields) if (isFilled(data[fld.k])) out[fld.k] = data[fld.k];
  return out;
}

module.exports = { SECTIONS, ALL_FIELDS, completion, publicValues, isFilled };
