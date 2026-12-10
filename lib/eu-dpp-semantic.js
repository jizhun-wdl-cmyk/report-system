'use strict';
/*
 * 欧盟登记册机器可读护照数据（DPP Registry — JSON 数据格式）
 * 依据：DPP Registry 语义数据资源 core 1.0.0 / product/batteries 1.0.0（2026-10-30 发布）
 *   - 登记册提交后按 uniqueProductIdentifier（护照地址）读取 JSON 数据，并按官方 JSON Schema / SHACL 规则校验
 *   - 字段名与受控词汇均使用官方标识
 * 说明：本模块负责数据转换与提交前自检；是否登记成功以欧盟登记册的处理结果为准。
 */

const CORE_ID = 'https://repository.product-passport.ec.europa.eu/core/1.0.0';
const BAT_ID = 'https://repository.product-passport.ec.europa.eu/product/batteries/1.0.0';
const V = {
  cat: 'https://repository.product-passport.ec.europa.eu/product/batteries/vocabs/battery-category#',
  chem: 'https://repository.product-passport.ec.europa.eu/product/batteries/vocabs/battery-chemistry#',
  sym: 'https://repository.product-passport.ec.europa.eu/product/batteries/vocabs/battery-chemical-symbol#',
  crm: 'https://repository.product-passport.ec.europa.eu/core/vocabs/critical-raw-material#',
  unit: 'https://repository.product-passport.ec.europa.eu/core/vocabs/measurement-unit#',
  gran: 'https://repository.product-passport.ec.europa.eu/core/vocabs/granularity-level#',
  status: 'https://repository.product-passport.ec.europa.eu/core/vocabs/instance-status#',
  obs: 'https://repository.product-passport.ec.europa.eu/core/vocabs/observed-characteristic#'
};
const SUB_DIR = { EV: 'evb', LMT: 'lmt', IND: 'ind' };

// 本系统电池类别 → 登记册产品子组
const SUBGROUP = { ev: 'EV', lmt: 'LMT', industrial: 'IND' };
const CATEGORY = { ev: 'electricVehicleBattery', lmt: 'lightMeansOfTransportBattery', industrial: 'industrialBattery' };
// 本系统电化学体系 → 官方受控词汇
const CHEMISTRY = {
  'Li-ion NMC': 'lithiumIonNMC', 'Li-ion LFP': 'lithiumIonLFP', 'Li-ion LMO': 'lithiumIonLMO', 'Li-ion LCO': 'lithiumIonLCO',
  'Li-ion NCA': 'lithiumIonNCA', 'Li-metal': 'lithiumMetal', 'NiMH': 'nickelMetalHydride', 'NiCd': 'nickelCadmium',
  'Lead-acid': 'leadAcid', 'Sodium-ion': 'sodiumIon'
};
// 材料名称 → 官方关键原材料词汇
const CRM_NAMES = {
  '锂': 'lithium', lithium: 'lithium', li: 'lithium',
  '钴': 'cobalt', cobalt: 'cobalt', co: 'cobalt',
  '镍': 'nickelBatteryGrade', nickel: 'nickelBatteryGrade', ni: 'nickelBatteryGrade',
  '锰': 'manganese', manganese: 'manganese', mn: 'manganese',
  '石墨': 'graphite', '天然石墨': 'graphite', graphite: 'graphite',
  '铜': 'copper', copper: 'copper', cu: 'copper',
  '铝': 'bauxiteAluminaAluminium', aluminium: 'bauxiteAluminaAluminium', aluminum: 'bauxiteAluminaAluminium', al: 'bauxiteAluminaAluminium',
  '钛': 'titaniumMetal', titanium: 'titaniumMetal', ti: 'titaniumMetal',
  '镁': 'magnesium', magnesium: 'magnesium', mg: 'magnesium',
  '硅': 'siliconMetal', silicon: 'siliconMetal', si: 'siliconMetal',
  '钨': 'tungsten', tungsten: 'tungsten', '钒': 'vanadium', vanadium: 'vanadium',
  '铌': 'niobium', niobium: 'niobium', '钽': 'tantalum', tantalum: 'tantalum',
  '锑': 'antimony', antimony: 'antimony', '砷': 'arsenic', arsenic: 'arsenic',
  '铍': 'beryllium', beryllium: 'beryllium', '铋': 'bismuth', bismuth: 'bismuth',
  '硼': 'boron', boron: 'boron', '镓': 'gallium', gallium: 'gallium',
  '锗': 'germanium', germanium: 'germanium', '铪': 'hafnium', hafnium: 'hafnium',
  '钪': 'scandium', scandium: 'scandium', '锶': 'strontium', strontium: 'strontium',
  '磷': 'phosphorus', phosphorus: 'phosphorus', '铂族': 'platinumGroupMetals',
  '轻稀土': 'lightRareEarthElements', '重稀土': 'heavyRareEarthElements',
  '氦': 'helium', '重晶石': 'baryte', '萤石': 'fluorspar', '焦煤': 'cokingCoal', '长石': 'feldspar', '磷酸盐岩': 'phosphateRock'
};

const ALPHA3 = { AF: 'AFG', AL: 'ALB', DZ: 'DZA', AR: 'ARG', AU: 'AUS', AT: 'AUT', BE: 'BEL', BR: 'BRA', BG: 'BGR', KH: 'KHM', CA: 'CAN', CL: 'CHL', CN: 'CHN', CO: 'COL', HR: 'HRV', CY: 'CYP', CZ: 'CZE', DK: 'DNK', EG: 'EGY', EE: 'EST', FI: 'FIN', FR: 'FRA', DE: 'DEU', GR: 'GRC', HK: 'HKG', HU: 'HUN', IS: 'ISL', IN: 'IND', ID: 'IDN', IE: 'IRL', IL: 'ISR', IT: 'ITA', JP: 'JPN', KR: 'KOR', LV: 'LVA', LT: 'LTU', LU: 'LUX', MY: 'MYS', MT: 'MLT', MX: 'MEX', NL: 'NLD', NZ: 'NZL', NO: 'NOR', PK: 'PAK', PE: 'PER', PH: 'PHL', PL: 'POL', PT: 'PRT', RO: 'ROU', RU: 'RUS', SA: 'SAU', RS: 'SRB', SG: 'SGP', SK: 'SVK', SI: 'SVN', ZA: 'ZAF', ES: 'ESP', SE: 'SWE', CH: 'CHE', TW: 'TWN', TH: 'THA', TR: 'TUR', UA: 'UKR', AE: 'ARE', GB: 'GBR', US: 'USA', VN: 'VNM' };

function num(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function text(v) { return v === undefined || v === null ? '' : String(v).trim(); }
function hasCJK(s) { return /[\u3400-\u9fff]/.test(String(s || '')); }
// 多语言字段：按内容自动标注语言（中文 → zh-CN，其余 → en-GB）
function ml(s) { const t = text(s); return t ? { [hasCJK(t) ? 'zh-CN' : 'en-GB']: t } : null; }
function alpha3(code) {
  const c = text(code).toUpperCase().replace(/[^A-Z]/g, '');
  if (c.length === 3) return c;
  return ALPHA3[c] || null;
}
// 形如 "0.5C" / "0.5 C" / "1/3" 的 C 倍率 → 数值
function parseCRate(s) {
  const t = text(s).toUpperCase().replace('C', '').trim();
  const m = /^(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (m) return Number(m[1]) / Number(m[2]);
  return num(t);
}
function splitRows(s) {
  return String(s || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.split('|').map((x) => x.trim()));
}
function round(v, n) { const p = Math.pow(10, n || 3); return Math.round(v * p) / p; }

// 按电化学体系推导关键原材料
function chemistryCrm(chemKey) {
  const out = new Set();
  if (/^lithium/.test(chemKey || '')) out.add('lithium');
  if (chemKey === 'lithiumIonNMC') { out.add('cobalt'); out.add('nickelBatteryGrade'); out.add('manganese'); }
  if (chemKey === 'lithiumIonLCO') out.add('cobalt');
  if (chemKey === 'lithiumIonNCA') out.add('nickelBatteryGrade');
  if (chemKey === 'lithiumIonLMO') out.add('manganese');
  if (chemKey === 'nickelMetalHydride' || chemKey === 'nickelCadmium') { out.add('nickelBatteryGrade'); out.add('manganese'); }
  return out;
}

/*
 * 生成登记册数据 + 提交前自检
 * rec：护照记录；opt：{ baseUrl, registrantIdentity }
 * 返回 { ok, subgroup, doc, missing:[{path,k,label}], warnings:[string], error? }
 */
function buildDpp(rec, opt) {
  const d = rec.data || {};
  const base = String((opt && opt.baseUrl) || '').replace(/\/+$/, '');
  const upi = base + '/p/eu/' + rec.qrToken;
  const missing = [];
  const warnings = [];
  const need = (path, k, label, ok) => { if (!ok) missing.push({ path, k, label }); return !!ok; };
  const set = (obj, key, val) => { if (val !== undefined && val !== null) obj[key] = val; };

  const sub = SUBGROUP[d.batteryCategory];
  if (!sub) {
    const cat = d.batteryCategory;
    const why = /portable/.test(cat || '') ? '便携式电池' : cat === 'sli' ? 'SLI 电池' : '该类别（' + (cat || '未选择') + '）';
    return { ok: false, subgroup: null, doc: null, missing, warnings, error: why + '不在欧盟登记册的电池护照登记范围内。按电池条例 (EU) 2023/1542 第77条，自 2027-02-18 起须登记的是 LMT（轻型交通工具）、电动汽车和 >2kWh 工业电池。如产品属于这三类，请把「电池类别」改为对应类别后再登记。' };
  }
  const chemKey = CHEMISTRY[d.chemistry];
  const active = rec.status === 'active';

  const doc = {
    uniqueProductIdentifier: upi,
    granularity: V.gran + 'item',
    dppStatus: V.status + (active ? 'validStatus' : 'invalidStatus'),
    contentSpecificationIds: [BAT_ID, CORE_ID, 'https://repository.product-passport.ec.europa.eu/product/batteries/subgroup/' + SUB_DIR[sub] + '/1.0.0']
  };
  set(doc, 'digitalProductPassportId', upi);
  if (need('lastUpdate', '', '护照缺少更新时间，请保存一次', !!rec.updatedAt)) doc.lastUpdate = rec.updatedAt;
  if (!active) warnings.push('护照尚未签发（当前状态：' + (rec.status || '草稿') + '），登记册读取到的护照状态为「无效」。请先签发再登记。');

  // ---- 登记人与制造商 ----
  if (need('registrantIdentity', '', '登记人名称（在「登记设置」中为该客户填写）', text(opt && opt.registrantIdentity))) doc.registrantIdentity = text(opt.registrantIdentity);

  const mName = text(d.manufacturerName);
  if (need('manufacturerIdentification.manufacturerName', 'manufacturerName', '制造商名称', mName)) doc.manufacturerIdentification = { manufacturerName: mName };

  const mAddr = text(d.manufacturerAddress);
  if (need('manufacturerPostalAddress', 'manufacturerAddress', '制造商地址', mAddr)) doc.manufacturerPostalAddress = mAddr;

  const contact = {};
  if (/^https?:\/\//i.test(text(d.manufacturerWebsite))) contact.manufacturerWebsite = text(d.manufacturerWebsite);
  if (text(d.manufacturerEmail)) contact.manufacturerEmail = /^mailto:/i.test(text(d.manufacturerEmail)) ? text(d.manufacturerEmail) : 'mailto:' + text(d.manufacturerEmail);
  if (need('manufacturerContactDetails', 'manufacturerWebsite', '制造商网址或邮箱（至少一项）', Object.keys(contact).length)) doc.manufacturerContactDetails = contact;

  // ---- 类别与标识 ----
  doc.batteryCategory = V.cat + CATEGORY[d.batteryCategory];
  // 型号与批次必须成对出现；其余标识可单独出现
  const ident = {};
  if (text(d.modelIdentifier) && text(d.batchNumber)) { ident.modelIdentifier = text(d.modelIdentifier); ident.batchNumber = text(d.batchNumber); }
  else if (text(d.modelIdentifier)) ident.otherIdentificationElement = text(d.modelIdentifier);
  else if (text(d.batchNumber)) ident.otherIdentificationElement = text(d.batchNumber);
  if (text(rec.serial)) ident.serialNumber = text(rec.serial);
  if (text(rec.gtin)) ident.productNumber = text(rec.gtin);
  if (!Object.keys(ident).length && text(d.additionalIds)) ident.otherIdentificationElement = text(d.additionalIds);
  if (need('batteryIdentification', 'gtin', '产品标识（GTIN-14、序列号、型号与批次至少一项）', Object.keys(ident).length > 0)) doc.batteryIdentification = ident;

  const place = {};
  if (text(d.manufactureCity)) place.manufacturingCity = text(d.manufactureCity);
  const country = alpha3(d.manufactureCountry);
  need('manufacturingPlace.manufacturingCountry', 'manufactureCountry', '制造国家（ISO 3166 三位字母代码，如 CHN）', country);
  need('manufacturingPlace', 'manufactureCity', '制造地点 — 城市', place.manufacturingCity);
  if (country) place.manufacturingCountry = country;
  if (country && place.manufacturingCity) doc.manufacturingPlace = place;

  const mdate = text(d.productionDate).slice(0, 7);
  if (need('manufacturingDate', 'productionDate', '生产日期', /^\d{4}-\d{2}$/.test(mdate))) doc.manufacturingDate = mdate;

  // ---- 重量 / 容量 / 体系 ----
  const kg = num(d.batteryWeightKg) != null ? num(d.batteryWeightKg) : num(d.weightKg);
  if (need('batteryWeight', 'batteryWeightKg', '电池重量 (kg)', kg != null)) doc.batteryWeight = { unit: V.unit + 'kilogram', value: kg };

  const kWh = num(d.capacityKwh), Vn = num(d.nominalVoltage);
  const ah = (kWh != null && Vn) ? (kWh * 1000) / Vn : (num(d.capacityMah) != null ? num(d.capacityMah) / 1000 : null);
  if (need('batteryCapacity', 'capacityKwh', '容量（kWh，需同时填写标称电压；或填写 mAh）', ah != null)) doc.batteryCapacity = { unit: V.unit + 'ampereHour', value: round(ah, 4) };

  if (need('batteryChemistry', 'chemistry', '电化学体系（须为官方词汇中的体系，如锂离子 NMC/LFP/LCO/NCA/LMO、锂金属、镍氢）', !!chemKey)) doc.batteryChemistry = [V.chem + chemKey];

  const haz = new Set();
  if (/^lithium/.test(chemKey || '')) haz.add('Lithium');
  if (chemKey === 'nickelCadmium' || /Cd|镉/i.test(text(d.hazardousSymbols))) haz.add('Cadmium');
  if (chemKey === 'leadAcid' || /Pb|铅/i.test(text(d.hazardousSymbols)) || num(d.recycledPbPct) > 0) haz.add('Lead');
  if (chemKey === 'nickelMetalHydride') haz.add('Nickel');
  for (const r of splitRows(d.svhcRows)) if (r[0]) haz.add(r[0]);
  if (need('hazardousSubstances', 'hazardousSymbols', '危险物质（锡和化学符号标识 / 关注物质清单）', haz.size > 0)) doc.hazardousSubstances = [...haz];

  const ext = ml(d.extinguisher);
  if (need('extinguishingAgent', 'extinguisher', '灭火剂', !!ext)) doc.extinguishingAgent = ext;

  const crm = new Set();
  for (const r of splitRows(d.materialRows)) {
    if (r[0] && /^(是|yes|true|1)$/i.test(r[3] || '')) {
      const key = CRM_NAMES[r[0]] || CRM_NAMES[r[0].toLowerCase()];
      if (key) crm.add(key);
    }
  }
  if (!crm.size) {
    for (const c of chemistryCrm(chemKey || '')) crm.add(c);
    if (/^lithium/.test(chemKey || '')) crm.add(/LTO|钛/i.test(text(d.anode)) ? 'titaniumMetal' : 'graphite');
    warnings.push('「材料组成」中没有标记关键原材料，系统已按电化学体系推导，请核对后补充材料清单。');
  }
  if (num(d.coContentKg) > 0) crm.add('cobalt');
  if (num(d.niContentKg) > 0) crm.add('nickelBatteryGrade');
  if (num(d.mnContentKg) > 0) crm.add('manganese');
  if (num(d.liContentKg) > 0) crm.add('lithium');
  if (need('criticalRawMaterials', 'materialRows', '关键原材料（在材料清单中把 CRM 一列标记为「是」）', crm.size > 0)) doc.criticalRawMaterials = [...crm].map((c) => V.crm + c);

  const ren = num(d.renewablePct);
  if (need('renewableContentShare', 'renewablePct', '可再生材料含量 (%)（无可填 0）', ren != null)) doc.renewableContentShare = { unit: V.unit + 'percent', value: ren };

  // ---- 电压 / 功率 / 温度 / 内阻 ----
  const tRef = num(d.tempRefC), tLo = num(d.minTempC), tHi = num(d.maxTempC);
  const lo = tLo != null ? tLo : tRef, hi = tHi != null ? tHi : tRef;
  const haveRange = lo != null && hi != null;
  const range = () => ({ observedCharacteristic: V.obs + 'temperature', lowerBound: lo, upperBound: hi, unit: V.unit + 'degreeCelsius' });
  const volt = (val, key, k, label) => {
    if (need(key, k, label, val != null && haveRange)) doc[key] = { unit: V.unit + 'volt', value: val, valueRange: range() };
  };
  volt(num(d.minVoltage), 'minimalVoltage', 'minVoltage', '最小电压 (V) 及电压参考温度 (°C)');
  volt(Vn, 'nominalVoltage', 'nominalVoltage', '标称电压 (V) 及电压参考温度 (°C)');
  volt(num(d.maxVoltage), 'maximumVoltage', 'maxVoltage', '最大电压 (V) 及电压参考温度 (°C)');

  const pw = num(d.powerW);
  if (need('originalPowerCapability', 'powerW', '原始功率 (W)', pw != null)) doc.originalPowerCapability = { unit: V.unit + 'watt', value: pw };

  const pl = num(d.powerLimitW);
  if (need('powerLimit', 'powerLimitW', '功率上限 (W)', pl != null && haveRange)) doc.powerLimit = [{ unit: V.unit + 'watt', value: pl, valueRange: range() }];

  const sLo = num(d.storageMinC), sHi = num(d.storageMaxC);
  if (need('notInUseTemperatureRange', 'storageMinC', '最低 / 最高存储温度 (°C)', sLo != null && sHi != null)) {
    doc.notInUseTemperatureRange = {
      notInUseTemperatureRangeTest: ml(d.tempRangeTest) || { 'en-GB': 'Declared by the manufacturer (storage temperature range)' },
      valueRange: { observedCharacteristic: V.obs + 'temperature', lowerBound: sLo, upperBound: sHi, unit: V.unit + 'degreeCelsius' }
    };
  }

  const packR = num(d.internalResistance) != null ? num(d.internalResistance) / 1000 : null;
  if (need('internalPackResistance', 'internalResistance', '电池内阻 (mΩ)', packR != null)) doc.internalPackResistance = { unit: V.unit + 'ohm', value: round(packR, 6) };

  let cellR = num(d.cellResistanceMohm) != null ? num(d.cellResistanceMohm) / 1000 : null;
  if (cellR == null && packR != null && num(d.cellsCount) > 0) {
    cellR = packR / num(d.cellsCount);
    warnings.push('电芯内阻未单独填写，系统按「电池内阻 ÷ 电芯数量」估算，请核对。');
  }
  if (need('internalCellResistance', 'cellResistanceMohm', '电芯内阻 (mΩ)', cellR != null)) doc.internalCellResistance = { unit: V.unit + 'ohm', value: round(cellR, 6) };

  const cRate = parseCRate(d.refDischargeRate);
  if (cRate != null) doc.cycleLifeDischargeCRate = { unit: V.unit + 'reciprocalHour', value: cRate };

  // ---- 符号 / 符合性声明 / 报废信息 ----
  if (need('separateCollectionSymbol', 'collectionSymbol', '分类收集符号（须选择「已标示」）', d.collectionSymbol === 'yes')) doc.separateCollectionSymbol = true;
  doc.chemicalSymbol = [V.sym + ((chemKey === 'nickelCadmium' || /Cd|镉/i.test(text(d.hazardousSymbols))) ? 'cadmiumSymbol' : (/Pb|铅/i.test(text(d.hazardousSymbols)) ? 'leadSymbol' : 'noneSymbol'))];

  const docUrl = text(d.complianceDocUrl);
  if (need('euDeclarationOfConformity.url', 'complianceDocUrl', '符合性声明（DoC）网址（须为 http/https 链接）', /^https?:\/\//i.test(docUrl))) {
    doc.euDeclarationOfConformity = {
      resourceTitle: 'EU declaration of conformity',
      contentType: /\.pdf(\?|$)/i.test(docUrl) ? 'application/pdf' : 'application/octet-stream',
      url: docUrl,
      language: 'en-GB'
    };
  }

  const WM = [
    ['endUserRoleInWastePrevention', 'endUserRole', '终端用户在废物预防中的作用'],
    ['endUserRoleInSeparateCollection', 'endUserSeparateNote', '终端用户在分类收集中的作用'],
    ['separateCollectionPoints', 'collectionUrl', '收藏 / 取货网址'],
    ['takeBackCollectionPoints', 'takeBackUrl', '回收点网址'],
    ['preparationForReuseFacilities', 'prepFacility', '再利用准备设施'],
    ['preparationForRepurposingFacilities', 'repurposeFacility', '改作其他准备设施'],
    ['wasteBatteryTreatmentFacilities', 'recyclingInfoUrl', '回收信息网址'],
    ['wasteBatterySafetyInstructions', 'disposalSafetyNote', '废电池处理安全说明'],
    ['batteryLabelSymbolMeaning', 'symbolMeaningNote', '标签和符号的含义'],
    ['batterySubstancesImpact', 'substanceImpactNote', '本电池所含物质的影响']
  ];
  const waste = {};
  for (const [key, k, label] of WM) {
    const v = ml(d[k]);
    need('wasteBatteryPreventionManagementInfo.' + key, k, label, !!v);
    if (v) waste[key] = v;
  }
  if (Object.keys(waste).length === WM.length) doc.wasteBatteryPreventionManagementInfo = waste;

  const cw = num(d.warrantyMonths);
  if (cw != null) doc.commercialWarrantyPeriod = Math.round(cw);

  // ---- 子组数据（LMT / IND / EVB 共用项）----
  const cycles = num(d.cycleLife);
  if (need('expectedLifetimeCycles', 'cycleLife', '循环寿命（次）', cycles != null && cycles >= 1)) doc.expectedLifetimeCycles = Math.round(cycles);
  doc.cycleLifeReferenceTest = ml(d.cycleLifeTest) || { 'en-GB': 'Declared by the manufacturer (cycle life reference test)' };

  const rte = num(d.rtePct);
  if (need('initialRoundTripEnergyEfficiency', 'rtePct', '往返效率 (%)', rte != null)) doc.initialRoundTripEnergyEfficiency = { unit: V.unit + 'percent', value: rte };

  const rte50 = num(d.rte50Pct);
  if (need('roundTripEfficiencyAtHalfCycleLife', 'rte50Pct', '50% 寿命时的往返效率 (%)', rte50 != null)) doc.roundTripEfficiencyAtHalfCycleLife = { unit: V.unit + 'percent', value: rte50 };

  const cc = parseCRate(d.refChargeRate);
  if (need('cycleLifeChargeCRate', 'refChargeRate', '参考充电 C 倍率（如 0.5）', cc != null)) doc.cycleLifeChargeCRate = { unit: V.unit + 'reciprocalHour', value: cc };

  if (sub === 'EV') {
    const soh = num(d.sohThreshold);
    if (need('capacityExhaustionThreshold', 'sohThreshold', '容量耗尽阈值（第二生命的 SoH 阈值 %）', soh != null)) doc.capacityExhaustionThreshold = { unit: V.unit + 'percent', value: soh };
  }

  return { ok: missing.length === 0, subgroup: sub, doc, missing, warnings };
}

// 提交登记用条目（粒度：单个产品 item）
function submissionItem(rec, baseUrl) {
  const d = rec.data || {};
  const base = String(baseUrl || '').replace(/\/+$/, '');
  const item = { uniqueProductIdentifier: base + '/p/eu/' + rec.qrToken, granularity: 'item' };
  if (text(d.modelIdentifier) && text(d.batchNumber)) { item.modelIdentifier = text(d.modelIdentifier); item.batchIdentifier = text(d.batchNumber); }
  return item;
}

module.exports = { buildDpp, submissionItem, SUBGROUP, CHEMISTRY, alpha3 };
