// 自定义武将：玩家在标题的「武将工房」里造的武将，存在这台浏览器里，开新局前当成一个数据包（core/pack.js）合并进数据。
// 走数据包这条路，是因为「一名新武将怎么编号、怎么取名、怎么排进某城的搜索队列」pack.js 已经写好了；规则核心不必为它改动。
// 纯逻辑（无 DOM）：src/app.js 画工房，node 工具和测试也能合成同一个包。
import { mergePack } from './pack.js';

export const CUSTOM_KEY = 'hd2d-custom-officers';
export const MAX_CUSTOM = 40;
// 名字会以文本和双引号属性两种形式进页面：不留任何标记字符（同 core/pack.js SAFE_NAME）。
const NAME = /^[^<>&"`\\\u0000-\u001f\u007f]{1,24}$/u;
const ARMIES = ['plain', 'mountain', 'water'];
export const APPEARS = ['search', 'initial']; // 在野（某城搜索可得）／开局即在该城效力
// 内置形象（assets/ai/portraits|faces 里 901 起的画，MOSS-Image 生成的女子）：记在 `builtin`，合并后当 art 编号直接查画，
// 和原版 0–236 的武将编号不撞。选了内置形象时 like 仍指向一位原武将，白兵／单挑的精灵还借他的。
// 形象不绑定具体人物：页面上只按编号显示「内置 n」，玩家自己给它取名。目前是 901–925 共 25 张（审核页点选的结果，按顺序排）。
export const BUILTIN_ART = [
  901, 902, 903, 904, 905, 906, 907, 908, 909, 910, 911, 912, 913, 914, 915, 916, 917, 918, 919, 920,
  921, 922, 923, 924, 925,
];
const num = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
export const nameOk = (s) => NAME.test(String(s ?? '').trim());

// 存下来的一条（字段都在 src/app.js 的表单里写）。读回时逐项收口：存档是玩家可改的 localStorage，不能拿它当可信数据。
const fix = (o, i) => {
  if (!o || typeof o !== 'object') return null;
  const name = String(o.name ?? '').trim();
  if (!nameOk(name)) return null;
  const like = num(o.like, 0, 1e4, 0);
  const year = num(o.year, 189, 300, 189);
  return {
    key: /^custom_[0-9]{1,4}$/.test(String(o.key ?? '')) ? o.key : `custom_${i + 1}`,
    name, like,
    hp: num(o.hp, 1, 9999, 80), war: num(o.war, 1, 9999, 60), int: num(o.int, 1, 9999, 60),
    virtue: num(o.virtue, 1, 9999, 50), loyalty: num(o.loyalty, 1, 9999, 70),
    level: num(o.level, 1, 8, 2), soldiers: num(o.soldiers, 0, 1000, 200),
    army: ARMIES.includes(o.army) ? o.army : 'plain',
    appear: APPEARS.includes(o.appear) ? o.appear : 'search',
    builtin: BUILTIN_ART.includes(o.builtin) ? o.builtin : null,
    city: num(o.city, 0, 999, 0), year,
    death: num(o.death, year, 400, 300),
  };
};

export function loadCustom() {
  let raw;
  try { raw = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? '[]'); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  return raw.map(fix).filter(Boolean).slice(0, MAX_CUSTOM);
}
export function saveCustom(list) {
  localStorage.setItem(CUSTOM_KEY, JSON.stringify(list.slice(0, MAX_CUSTOM).map(fix).filter(Boolean)));
}
// 没被占用的小符号（officer.custom_1、custom_2…）：packs 用符号指人，重名符号会让整包读不进来。
export const newCustomKey = (list) => {
  const used = new Set(list.map((o) => o.key));
  let n = 1;
  while (used.has(`custom_${n}`)) n++;
  return `custom_${n}`;
};

// 合成的包：meta 只写格式允许的字段（名字在 locales 里，pack.js 不允许 meta.name）。
export function customPack(list) {
  const names = {};
  const add = list.map((o) => {
    names[`officer.${o.key}`] = o.name;
    return {
      key: o.key, like: o.like, appear: o.appear, city: o.city, year: o.year, death: o.death, army: o.army,
      hp: o.hp, war: o.war, int: o.int, virtue: o.virtue, loyalty: o.loyalty, level: o.level, soldiers: o.soldiers, exp: 0,
    };
  });
  const packName = 'custom_officers'; // 只做符号，显示名在 locales.pack.name
  return {
    meta: { id: 'custom-officers', version: '1.0', game: 2 },
    officers: { add },
    locales: { 'zh-Hans': { 'pack.name': packName, ...names }, en: { 'pack.name': packName, ...names } },
  };
}

// 合并进当前数据（base 是 BASE 或已并入某个数据包的 D）。返回 { data, errors }：data 为 null 表示这包读不进来，
// 调用方应当保持原数据不动（自定义武将不该让游戏开不了局）。
// 并入后恢复上一个数据包的 strings / pack 信息：mergePack 只记自己这一包的。
export function mergeCustom(base, list) {
  if (!Array.isArray(list) || !list.length) return { data: base, errors: [] };
  const { data, errors } = mergePack(base, customPack(list));
  if (!data) return { data: null, errors };
  // 选了内置形象的，画用那一张（mergePack 只会按 like 借原武将的画）。
  const n = base.officers.length;
  list.forEach((o, i) => { if (o.builtin != null && data.officers[n + i]) data.officers[n + i].art = o.builtin; });
  const strings = {};
  for (const [loc, m] of Object.entries(base.strings ?? {})) strings[loc] = { ...m };
  for (const [loc, m] of Object.entries(data.strings ?? {})) strings[loc] = { ...strings[loc], ...m };
  data.strings = strings;
  // 上一个数据包的说明（标题上的「数据包」按钮按 d.pack 显示）：这一包不是数据包，别让它顶替。
  if (base.pack) data.pack = base.pack; else delete data.pack;
  return { data, errors };
}
