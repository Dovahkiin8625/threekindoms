// 修改器 (2026-12-18): the switches the 修改器 dialog keeps, and the few hooks the rules read them through.
// The switches live in localStorage, never in a record: a cheat on does not change the save format, so an old
// record still loads, and a record written with a cheat on is a record like any other. Nothing here imports the
// game, so core/game.js and core/field.js may read it without a cycle.
//
// What each switch does is enforced where the rule rolls or charges (core/game.js, core/field.js):
//   books 命令书锁定     every command costs no book (and the month starts with 99)
//   noCost 金米不减      开发/防灾/赏赐/读书/治疗/征兵/买米/买装备 不扣金米宝
//   domestic 内政必大成功 开发/防灾/施舍 直接到本项上限
//   search 搜索必得将     a search in a city with room always turns up a general, and he joins
//   canHire 招揽必成功    搜索出的要价武将要价 0、必来；劝诱/流言 必成
//   plot 劝诱流言必成    (kept apart from canHire for a save with only one of them wanted)
//   cap 城池将领上限      how many generals a city holds and a 搜索/劝诱/调动 accepts (default 10)
// Battlefield (core/field.js): pool 行动力回满·免费, keepTroops 兵力不减, keepHp 体力不减,
//   dmg 我方伤害倍率 1..10, stratHit 计策必中, stratFree 计策免费, rice 兵粮不减, day 天数不推进,
//   paralyze 敌军行动力清零.
const KEY = 'hd2d-cheats';
export const CHEAT_DEF = {
  books: false, noCost: false, domestic: false, search: false, canHire: false, plot: false,
  cap: 10,
  pool: false, keepTroops: false, keepHp: false, dmg: 1, stratHit: false, stratFree: false,
  rice: false, day: false, paralyze: false,
};
let S = { ...CHEAT_DEF };
export function loadCheats() {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) {
      const j = JSON.parse(raw);
      S = { ...CHEAT_DEF };
      for (const k of Object.keys(CHEAT_DEF)) if (j[k] != null && typeof j[k] === typeof CHEAT_DEF[k]) S[k] = j[k];
    }
  } catch { S = { ...CHEAT_DEF }; }
  return S;
}
export const cheats = () => S;
export function setCheat(k, v) {
  if (!(k in CHEAT_DEF)) return S;
  S = { ...S, [k]: typeof CHEAT_DEF[k] === 'number' ? Math.round(Number(v) || 0) : !!v };
  if (k === 'cap') S.cap = cityCap();
  if (k === 'dmg') S.dmg = Math.max(1, Math.min(10, S.dmg));
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(S)); } catch {}
  return S;
}
export function resetCheats() {
  S = { ...CHEAT_DEF };
  try { globalThis.localStorage?.removeItem(KEY); } catch {}
  return S;
}
// A city's room for generals: 10 in the original; the 修改器 may set it to anything 1..30.
export const cityCap = () => Math.max(1, Math.min(30, Math.round(S.cap || 10)));
// Paying a city's chest, through one gate so 金米不减 covers every place that charges it (开发, 防灾, 赏赐,
// 读书, 治疗, 征兵, 买米, 买装备, 施舍).
export function pay(c, { gold = 0, rice = 0, treasure = 0 } = {}) {
  if (S.noCost) return c;
  if (gold) c.gold = Math.max(0, c.gold - gold);
  if (rice) c.rice = Math.max(0, c.rice - rice);
  if (treasure) c.treasure = Math.max(0, c.treasure - treasure);
  return c;
}
loadCheats();
