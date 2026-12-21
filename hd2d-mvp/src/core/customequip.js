// 自定义装备：玩家自己造的武器／护甲，和自定义武将（core/custom.js）同一套路——本机 localStorage 一份，开局时并进数据，
// 存完要重新载入页面才进战局。不写成数据包，是因为数据包的装备表（core/pack.js）没有「加一件」这条路。
// 编号接着原版 32 件往后排（32 起），原版 0–31 一个都不挪：存档里的 weapon / armor 是编号，挪了就会串。
// 武器还是按 cat（剑／刀／枪）进场，只是编号不在 0–23 的段里，取武器类的地方要问 cat（core/pack.js setEquipCats、
// core/game.js weaponGroup），不然自定义的枪会按刀去挑动作。
export const CE_KEY = 'hd2d-custom-equipment';
export const MAX_CE = 40;
export const CE_KINDS = ['sword', 'blade', 'spear', 'armor'];
// 内置图片：assets/ai/icon/equip/lib/w01–w16（武器）与 a01–a15（护甲），tools/equip_lib_prompts.mjs 出图、
// slice_equip_lib.py 切图。2026-12-21 换成热血传奇的行头，由低到高：
//   祖玛   武器 裁决之杖／骨玉权杖／龙纹剑     衣服 战神盔甲／恶魔长袍／幽灵战衣
//   赤月   武器 屠龙／噬魂法杖／逍遥扇         衣服 圣战宝甲／法神披风／天尊道袍
//   魔龙   武器 开天／玄天／镇天               衣服 雷霆战甲／凤天魔甲
//   火龙   武器 火龙之刃                       衣服 火龙战甲
//   王者   武器 王者剑／王者之刃／王者之杖     衣服 王者战甲／王者魔甲／王者道袍
//   主宰   武器 主宰神剑                       衣服 主宰神甲
//   传奇   武器 传奇战刃                       衣服 传奇战甲
//   热血   武器 热血战刃                       衣服 热血战甲
export const CE_COUNT = { weapon: 16, armor: 15 };
export const CE_ALL_CITIES = -1; // 在售城池：-1 = 各地有武器店的城
const NAME = /^[^<>&"`\\\u0000-\u001f\u007f]{1,24}$/u; // 同 core/custom.js：名字会进文本与双引号属性
const ART = /^([wa])(0[1-9]|1[0-6])$/;
// 存着的 art 必须落在这一类的张数里（a16 / w17 这类越界的当没填，回落到按序号挑）
const artOk = (art, armor) => {
  const m = ART.exec(String(art ?? ''));
  if (!m || (m[1] === 'a') !== !!armor) return false;
  return Number(m[2]) <= CE_COUNT[armor ? 'armor' : 'weapon'];
};
const num = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
export const nameOk = (s) => NAME.test(String(s ?? '').trim());
// 第 n 张（0 起）内置图：w01…w16 给武器，a01…a15 给护甲
export const ceArt = (kind, n) => `${kind === 'armor' ? 'a' : 'w'}${String(n + 1).padStart(2, '0')}`;
export const ceIcon = (art) => `assets/ai/icon/equip/lib/${art}.webp`;
export const ceArtKind = (art) => (String(art).startsWith('a') ? 'armor' : 'weapon');
// 一类装备的内置图清单（选图页按它铺格子）
export const ceArtList = (kind) => Array.from({ length: CE_COUNT[kind === 'armor' ? 'armor' : 'weapon'] }, (_, i) => ceArt(kind, i));

const fix = (o, i) => {
  if (!o || typeof o !== 'object') return null;
  const name = String(o.name ?? '').trim();
  if (!nameOk(name)) return null;
  const kind = CE_KINDS.includes(o.kind) ? o.kind : 'sword';
  const armor = kind === 'armor';
  // 图要和类对得上：护甲不能穿武器的图
  const art = artOk(o.art, armor) ? o.art : ceArt(kind, i % CE_COUNT[armor ? 'armor' : 'weapon']);
  return {
    key: /^custom_eq_[0-9]{1,4}$/.test(String(o.key ?? '')) ? o.key : `custom_eq_${i + 1}`,
    name, kind, art,
    atk: armor ? 0 : num(o.atk, 0, 99, 10),
    dfn: armor ? num(o.dfn, 0, 99, 6) : 0,
    weight: num(o.weight, 1, 99, 5),
    price: num(o.price, 1, 9999, 100),
    city: num(o.city, CE_ALL_CITIES, 999, CE_ALL_CITIES),
  };
};

export function loadCEQ() {
  let raw;
  try { raw = JSON.parse(localStorage.getItem(CE_KEY) ?? '[]'); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  return raw.map(fix).filter(Boolean).slice(0, MAX_CE);
}
export function saveCEQ(list) {
  localStorage.setItem(CE_KEY, JSON.stringify(list.slice(0, MAX_CE).map(fix).filter(Boolean)));
}
export const newCEQKey = (list) => {
  const used = new Set(list.map((o) => o.key));
  let n = 1;
  while (used.has(`custom_eq_${n}`)) n++;
  return `custom_eq_${n}`;
};

// 并进当前数据（base 是 BASE 或已并入数据包／自定义武将的 D）。装备表与城池都换成新的数组，不改手上这份。
// 每件接到 equipment 末尾（id 顺延），再挂进有武器店的城的 shop / field_shop，这样才买得到。
// { data, errors }：errors 里的条目只是跳过那一件，不会让整包读不进来。
export function mergeCustomEquip(base, list) {
  if (!Array.isArray(list) || !list.length) return { data: base, errors: [] };
  const equipment = base.equipment.map((e) => ({ ...e }));
  const cities = base.cities.map((c) => ({ ...c, shop: [...(c.shop ?? [])], field_shop: [...(c.field_shop ?? [])] }));
  const errors = [];
  const used = new Set(equipment.map((e) => e.key));
  for (const o of list) {
    if (used.has(o.key)) { errors.push(`custom equipment ${o.key}: duplicate key`); continue; }
    used.add(o.key);
    const id = equipment.length;
    equipment.push({
      id, key: o.key, kind: o.kind === 'armor' ? 'armor' : 'weapon', cat: o.kind,
      atk: o.atk, dfn: o.dfn, weight: o.weight, price: o.price,
      name: o.name, art: o.art, mod: true, // name: 显示名直接用玩家的字，不进语言表；art: 内置图
    });
    for (const c of cities) {
      if (!c.facilities?.weapons) continue;
      if (o.city !== CE_ALL_CITIES && o.city !== c.id) continue;
      c.shop.push(id);
      c.field_shop.push(id);
    }
  }
  return { data: { ...base, equipment, cities }, errors };
}
