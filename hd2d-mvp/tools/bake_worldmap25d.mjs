// 大地图 2.5D 烘焙器（"画出来的斜俯视地图"）：node tools/bake_worldmap25d.mjs [--season spring|summer|autumn|winter|all]
//   [--crop x0,y0,w,h] [--out 文件.png]
// 素材：ComfyUI 出的正俯视手绘材质（assets/ai/worldmap25d/materials/<name>.rgb，768² rgb24 裸数据），
//       城池图（assets/ai/worldmap25d/sprites/<tier>.rgb，768²，米色纸底，烘焙时按四角白平衡抠出、正片叠底）。
// 输出：assets/ai/sandtable/flat25d/<season>.png（3698×3005，转 webp 用）与 board.json（照抄 flat 的相机数据）。
//
// 与官方 tools/bake_strategy_flat.mjs（要 playwright 与沙盘 glb 实时渲染，拍成照片）不同，这里没有 3D 渲染：
// 逐像素把手绘材质按沙盘高度场贴到斜俯视的透视画面上（11 系数相机，最小二乘拟沙盘城池与平铺城池），
// 山体明暗自西北来，海按深浅上色，河流与道路是画出来的矢量笔触，城池是 ComfyUI 的图正片叠底压上去的。
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, readdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RIVERS, LAKES, RANGES, ranges, aridity, plateaus } from '../src/china.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MATDIR = join(ROOT, 'assets/ai/worldmap25d/materials');
const SPRDIR = join(ROOT, 'assets/ai/worldmap25d/sprites');
const SAND = join(ROOT, 'assets/ai/sandtable/board');
const FLAT = join(ROOT, 'assets/ai/sandtable/flat');
const OUTDIR = join(ROOT, 'assets/ai/sandtable/flat25d');

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const SEASON = arg('--season', 'all');
const CROP = arg('--crop', null);
const OUT = arg('--out', null);

const SEA_Y = 0.14;
const toX = (lon) => (lon - 111.5) * 0.9, toZ = (lat) => -(lat - 31.5);
const lonOf = (x) => x / 0.9 + 111.5, latOf = (z) => 31.5 - z;

// ---------------- 数据 ----------------
const meta = JSON.parse(readFileSync(join(SAND, 'board.json'), 'utf8'));
const flat = JSON.parse(readFileSync(join(FLAT, 'board.json'), 'utf8'));
const hbuf = readFileSync(join(SAND, 'height.bin'));
const height = new Uint16Array(hbuf.buffer.slice(hbuf.byteOffset, hbuf.byteOffset + hbuf.byteLength));
const [X0, , Z0] = meta.box, [GW, GH] = meta.grid, [DX, DZ] = meta.step, [H0, H1] = meta.h;
const hAt = (x, z) => {
  const fk = (x - X0) / DX, fj = (z - Z0) / DZ, k = Math.floor(fk), j = Math.floor(fj), a = fk - k, b = fj - j;
  const at = (kk, jj) => H0 + height[Math.min(GH - 1, Math.max(0, jj)) * GW + Math.min(GW - 1, Math.max(0, kk))] / 65535 * (H1 - H0);
  return (at(k, j) * (1 - a) + at(k + 1, j) * a) * (1 - b) + (at(k, j + 1) * (1 - a) + at(k + 1, j + 1) * a) * b;
};

// ---- 相机：沙盘 3D 城池 → 画面点，11 系数最小二乘（同 strategyflat.js 的 packBoard） ----
function solve(A, b, n) {
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    const d = A[i][i] || 1e-12;
    for (let r = i + 1; r < n; r++) { const f = A[r][i] / d; if (!f) continue; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = s / (A[i][i] || 1e-12); }
  return [...x];
}
const P = (() => {
  const byId = new Map(flat.cities.map((c) => [c.id, c]));
  const A = Array.from({ length: 11 }, () => new Float64Array(11)), b = new Float64Array(11);
  for (const c of meta.cities) {
    const f = byId.get(c.id); if (!f) continue;
    const rows = [
      [[c.mx, c.y, c.mz, 1, 0, 0, 0, 0, -f.cx * c.mx, -f.cx * c.y, -f.cx * c.mz], f.cx],
      [[0, 0, 0, 0, c.mx, c.y, c.mz, 1, -f.cy * c.mx, -f.cy * c.y, -f.cy * c.mz], f.cy],
    ];
    for (const [r, v] of rows) for (let i = 0; i < 11; i++) { for (let j = 0; j < 11; j++) A[i][j] += r[i] * r[j]; b[i] += r[i] * v; }
  }
  return solve(A, b, 11);
})();
const projW = (x, y, z) => P[8] * x + P[9] * y + P[10] * z + 1;
const proj = (x, y, z) => { const w = projW(x, y, z); return [(P[0] * x + P[1] * y + P[2] * z + P[3]) / w, (P[4] * x + P[5] * y + P[6] * z + P[7]) / w, w]; };
// 该点附近 1 个世界单位在画面上有多长（像素）——笔触与符号都按它换算，别再假设一个常数
const scaleAt = (x, y, z) => {
  const [u1, v1] = proj(x, y, z), [u2, v2] = proj(x + 0.5, y, z), [u3, v3] = proj(x, y, z + 0.5);
  return (Math.hypot(u2 - u1, v2 - v1) + Math.hypot(u3 - u1, v3 - v1)) / 1.0;
};
const maxH = H1 + 0.4;
function groundAt(u, v) {
  let y = SEA_Y;
  for (let it = 0; it < 4; it++) {
    const a11 = P[0] - u * P[8], a12 = P[2] - u * P[10], a21 = P[4] - v * P[8], a22 = P[6] - v * P[10];
    const b1 = u * (1 + P[9] * y) - P[1] * y - P[3], b2 = v * (1 + P[9] * y) - P[5] * y - P[7];
    const det = a11 * a22 - a12 * a21;
    if (Math.abs(det) < 1e-9) return null;
    const x = (b1 * a22 - b2 * a12) / det, z = (a11 * b2 - a21 * b1) / det;
    y = Math.min(maxH, Math.max(H0, hAt(x, z)));
    if (it === 3) return { x, z };
  }
  return null;
}

// ---------------- 环境网格：山脉高度、干燥度、湖、离城远近（0.02°，逐像素双线性采样） ----------------
const GL = 0.02, LON0 = 94, LAT0 = 17, NX = Math.round((128 - LON0) / GL), NY = Math.round((46 - LAT0) / GL);
const envR = new Float32Array(NX * NY), envA = new Float32Array(NX * NY);
const lakeD = new Float32Array(NX * NY).fill(9), lakeW = new Float32Array(NX * NY).fill(0.3);
const farmW = new Float32Array(NX * NY);
const gk = (i, j) => j * NX + i;
{
  const t0 = Date.now();
  for (let j = 0; j < NY; j++) {
    const lat = LAT0 + j * GL;
    for (let i = 0; i < NX; i++) { const k = gk(i, j), lon = LON0 + i * GL; envR[k] = ranges(lon, lat); envA[k] = aridity(lon, lat); }
  }
  for (const l of LAKES) {
    const r = Math.max(l.rx, l.ry) * 2, i0 = Math.max(0, Math.floor((l.lon - r - LON0) / GL)), i1 = Math.min(NX - 1, Math.ceil((l.lon + r - LON0) / GL));
    const j0 = Math.max(0, Math.floor((l.lat - r - LAT0) / GL)), j1 = Math.min(NY - 1, Math.ceil((l.lat + r - LAT0) / GL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.max(0, Math.hypot((LON0 + i * GL - l.lon) / l.rx, (LAT0 + j * GL - l.lat) / l.ry) - 1) * Math.min(l.rx, l.ry) * 0.95;
      const k = gk(i, j); if (d < lakeD[k]) { lakeD[k] = d; lakeW[k] = Math.min(l.rx, l.ry) * 0.85; }
    }
  }
  console.log(`env grid ${NX}x${NY} ${Date.now() - t0}ms`);
}
const gridAt = (arr, lon, lat) => {
  const fk = (lon - LON0) / GL, fj = (lat - LAT0) / GL;
  const k = Math.min(NX - 2, Math.max(0, Math.floor(fk))), j = Math.min(NY - 2, Math.max(0, Math.floor(fj))), a = fk - k, b = fj - j;
  const s = (kk, jj) => arr[Math.min(NY - 1, Math.max(0, jj)) * NX + Math.min(NX - 1, Math.max(0, kk))];
  return (s(k, j) * (1 - a) + s(k + 1, j) * a) * (1 - b) + (s(k, j + 1) * (1 - a) + s(k + 1, j + 1) * a) * b;
};

// ---------------- 材质 ----------------
const TS = 768;
const loadRGB = (p) => new Uint8Array(readFileSync(p).subarray(0, TS * TS * 3));
const MATNAME = ['grass', 'dry', 'rock', 'snow', 'sand', 'farm', 'forest', 'water', 'shoal'];
const MAT = MATNAME.map((name) => {
  const p = join(MATDIR, `${name}.rgb`);
  if (!existsSync(p)) { console.error(`missing material ${p}`); process.exit(1); }
  return loadRGB(p);
});
const TMP = [0, 0, 0];
const sample = (tex, u, v) => {
  const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
  const x0 = ((iu % TS) + TS) % TS, x1 = (x0 + 1) % TS, y0 = ((iv % TS) + TS) % TS, y1 = (y0 + 1) % TS;
  const p00 = (y0 * TS + x0) * 3, p10 = (y0 * TS + x1) * 3, p01 = (y1 * TS + x0) * 3, p11 = (y1 * TS + x1) * 3;
  const g00 = 1 - fu, g10 = fu, h00 = 1 - fv, h10 = fv;
  TMP[0] = ((tex[p00] * g00 + tex[p10] * g10) * h00 + (tex[p01] * g00 + tex[p11] * g10) * h10) / 255;
  TMP[1] = ((tex[p00 + 1] * g00 + tex[p10 + 1] * g10) * h00 + (tex[p01 + 1] * g00 + tex[p11 + 1] * g10) * h10) / 255;
  TMP[2] = ((tex[p00 + 2] * g00 + tex[p10 + 2] * g10) * h00 + (tex[p01 + 2] * g00 + tex[p11 + 2] * g10) * h10) / 255;
  return TMP;
};
// 两层叠采（第二层转开、换尺度），压掉平铺重复感
const sample2 = (tex, x, z, sc, ox, oz) => {
  sample(tex, x * sc + ox, z * sc + oz);
  const r = TMP[0], g = TMP[1], b = TMP[2];
  sample(tex, z * sc * 1.27 - ox, -x * sc * 0.86 + oz);
  TMP[0] = r * 0.6 + TMP[0] * 0.4; TMP[1] = g * 0.6 + TMP[1] * 0.4; TMP[2] = b * 0.6 + TMP[2] * 0.4;
  return TMP;
};

// ---------------- 噪声与工具 ----------------
const hash = (i, j, s) => { let h = (i * 374761393 + j * 668265263 + s * 1442695040) | 0; h = (h ^ (h >> 13)) * 1274126177 | 0; return ((h ^ (h >> 16)) >>> 0) / 4294967295; };
const vnoise = (x, y, s = 0) => {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
};
const fbm = (x, y, s = 0) => vnoise(x, y, s) * 0.55 + vnoise(x * 2.1, y * 2.1, s + 1) * 0.28 + vnoise(x * 4.3, y * 4.3, s + 2) * 0.17;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// 定好的颜料色（手绘地图的底色），材质的明暗只当笔触
const BASE = {
  grass: [0.58, 0.66, 0.45], dry: [0.78, 0.68, 0.44], rock: [0.6, 0.58, 0.54],
  snow: [0.94, 0.95, 0.98], forest: [0.34, 0.47, 0.34], farm: [0.74, 0.72, 0.48],
};
// 季节调色：底色 × 系数
const SEASONAL = {
  spring: { grass: [0.99, 1.02, 0.96], dry: [1.02, 0.99, 0.92], farm: [0.99, 1.03, 0.92], forest: [0.93, 1.02, 0.93], rock: [1.08, 1.06, 1.02], snow: [1, 1, 1], sea: [0.95, 1.0, 1.02], light: [1.03, 1.02, 1.0], snowA: 1.6, snowK: 0.8, warm: 0.006 },
  summer: { grass: [0.85, 1.0, 0.82], dry: [1.05, 0.98, 0.86], farm: [0.88, 1.02, 0.84], forest: [0.82, 0.99, 0.86], rock: [1.08, 1.06, 1.02], snow: [1, 1, 1], sea: [0.93, 0.99, 1.04], light: [1.0, 1.02, 1.0], snowA: 1.65, snowK: 0.62, warm: 0 },
  autumn: { grass: [1.14, 1.02, 0.76], dry: [1.1, 1.0, 0.82], farm: [1.18, 1.0, 0.72], forest: [1.1, 0.96, 0.72], rock: [1.1, 1.06, 1.0], snow: [1, 1, 1], sea: [0.96, 1.0, 1.02], light: [1.05, 1.0, 0.94], snowA: 1.5, snowK: 0.85, warm: 0.035 },
  winter: { grass: [0.96, 1.0, 1.03], dry: [1.0, 1.0, 1.03], farm: [0.99, 1.01, 1.04], forest: [0.9, 0.97, 1.02], rock: [1.08, 1.08, 1.1], snow: [1, 1, 1], sea: [0.92, 0.99, 1.08], light: [0.99, 1.0, 1.06], snowA: 0.9, snowK: 2.2, warm: -0.015 },
};

// ---------------- 城池 ----------------
const CITY = flat.cities.map((c) => {
  const m = meta.cities.find((k) => k.id === c.id) ?? {};
  return { ...c, tier: m.tier ?? 'county', w: projW(m.mx ?? 0, m.y ?? 0, m.mz ?? 0), wx: 0, wz: 0 };
});
const meanW = CITY.reduce((s, c) => s + c.w, 0) / CITY.length;
for (const c of CITY) { const g = groundAt(c.cx, c.cy); if (g) { c.wx = g.x; c.wz = g.z; } }
{ // 城周的田
  const reach = 1.6;
  for (const c of CITY) {
    const lon = lonOf(c.wx), lat = latOf(c.wz);
    const i0 = Math.max(0, Math.floor((lon - reach - LON0) / GL)), i1 = Math.min(NX - 1, Math.ceil((lon + reach - LON0) / GL));
    const j0 = Math.max(0, Math.floor((lat - reach - LAT0) / GL)), j1 = Math.min(NY - 1, Math.ceil((lat + reach - LAT0) / GL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(LON0 + i * GL - lon, LAT0 + j * GL - lat), k = gk(i, j);
      if (d < reach) farmW[k] = Math.max(farmW[k], 1 - d / reach);
    }
  }
}

// 城池/符号图：四角白平衡（纸底压成白）后按"离白多远"取 alpha，并建好 mip 层（缩小盖章不糊不闪）
const mipOf = (d, w, h) => {
  const w2 = w >> 1, h2 = h >> 1, o2 = new Uint8Array(w2 * h2 * 4);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const i = ((y * 2 + dy) * w + x * 2 + dx) * 4, al = d[i + 3] / 255;
      r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; a += al;
    }
    const k = a || 1, j = (y * w2 + x) * 4;
    o2[j] = r / k; o2[j + 1] = g / k; o2[j + 2] = b / k; o2[j + 3] = a / 4 * 255;
  }
  return { d: o2, w: w2, h: h2 };
};
const loadSpr = (name) => {
  const p = join(SPRDIR, `${name}.rgb`);
  if (!existsSync(p)) return null;
  const d = loadRGB(p), corner = [0, 0, 0];
  for (const [dx, dy] of [[0, 0], [TS - 8, 0], [0, TS - 8], [TS - 8, TS - 8]]) { const o = (dy * TS + dx) * 3; corner[0] += d[o] / 4; corner[1] += d[o + 1] / 4; corner[2] += d[o + 2] / 4; }
  const out = new Uint8Array(TS * TS * 4);
  let x0 = TS, y0 = TS, x1 = 0, y1 = 0;
  for (let i = 0, o = 0; i < TS * TS; i++, o += 3) {
    const r0 = clamp(d[o] / corner[0], 0, 1), g0 = clamp(d[o + 1] / corner[1], 0, 1), b0 = clamp(d[o + 2] / corner[2], 0, 1);
    // 提一点反差，让墨线与瓦面在正片叠底后还看得清
    const r = Math.pow(r0, 1.4) * 255, g = Math.pow(g0, 1.4) * 255, b = Math.pow(b0, 1.4) * 255;
    const dk = 1 - Math.min(r, g, b) / 255; // 纸底几乎为 0，墨与彩色越大
    const a = clamp((dk - 0.13) * 4.6, 0, 1);
    out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; out[i * 4 + 3] = a * 255;
    if (a > 0.5) { const x = i % TS, y = (i / TS) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const mips = [{ d: out, w: TS, h: TS }];
  while (mips[mips.length - 1].w > 24) mips.push(mipOf(mips[mips.length - 1].d, mips[mips.length - 1].w, mips[mips.length - 1].h));
  return { mips, box: [x0, y0, x1, y1] };
};
const SPR = { capital: loadSpr('capital'), major: loadSpr('major'), county: loadSpr('county') };
const GLYPH = { ridge: loadSpr('ridge'), hill: loadSpr('hill'), forest: loadSpr('forest') };
console.log('glyphs:', Object.entries(GLYPH).map(([k, v]) => k + (v ? '+' : '-')).join(' '), 'sprites:', Object.entries(SPR).map(([k, v]) => `${k}:${v ? `${v.box[2] - v.box[0]}x${v.box[3] - v.box[1]}` : '-'}`).join(' '));

// ---------------- 画布 ----------------
const FULL = { x0: Math.floor(flat.bounds.x0), y0: Math.floor(flat.bounds.y0), x1: Math.ceil(flat.bounds.x1), y1: Math.ceil(flat.bounds.y1) };
const frame = CROP ? (() => { const [x, y, w, h] = CROP.split(',').map(Number); return { x0: x, y0: y, x1: x + w, y1: y + h }; })() : FULL;
const W = Math.round(frame.x1 - frame.x0), H = Math.round(frame.y1 - frame.y0);
const rgb = new Uint8Array(W * H * 3), alpha = new Uint8Array(W * H).fill(255), land = new Uint8Array(W * H);

// 材质权重用的车间缓冲（避免逐像素开数组）：MW 的顺序 = 草、枯草、石、雪、林、田
const MW = new Float32Array(6);
const MATIDX = [0, 1, 2, 3, 6, 5], MATKEY = ['grass', 'dry', 'rock', 'snow', 'forest', 'farm'];
const MSCR = [300, 330, 320, 300, 300, 380];

function paint(season) {
  const S = SEASONAL[season], t0 = Date.now();
  for (let py = 0; py < H; py++) {
    const v = frame.y0 + py + 0.5;
    for (let px = 0; px < W; px++) {
      const u = frame.x0 + px + 0.5, o = py * W + px;
      const g = groundAt(u, v);
      if (!g) { alpha[o] = 0; continue; }
      const { x, z } = g;
      if (x < meta.box[0] || x > meta.box[1] || z < meta.box[2] || z > meta.box[3]) { alpha[o] = 0; continue; }
      const lon = lonOf(x), lat = latOf(z);
      const h = hAt(x, z), e = 0.11;
      const hx = (hAt(x + e, z) - hAt(x - e, z)) / (2 * e), hz = (hAt(x, z + e) - hAt(x, z - e)) / (2 * e);
      const slope = Math.hypot(hx, hz);
      const isLand = h > SEA_Y + 0.004;
      land[o] = isLand ? 1 : 0;
      const n1 = fbm(x * 1.7, z * 1.7, 11), n2 = fbm(x * 6.5 + 40, z * 6.5, 23);

      let r, gg, b;
      const rd = gridAt(lakeD, lon, lat), rwL = Math.max(0.1, gridAt(lakeW, lon, lat));
      const lakeA = isLand ? clamp((rwL - rd) / (rwL * 0.8), 0, 1) : 0;
      if (!isLand || lakeA > 0.02) {
        const depth = SEA_Y - h;
        const deep = isLand ? 0.26 + 0.5 * lakeA + 0.08 * (n2 - 0.5) : sm(0.02, 0.26, depth);
        sample2(MAT[7], x, z, 300, 0, 0); const w0 = TMP[0], w1 = TMP[1], w2 = TMP[2];
        sample2(MAT[8], x, z, 340, 30, 60); const s0 = TMP[0], s1 = TMP[1], s2 = TMP[2];
        const lum = 0.3 * mix(s0, w0, deep) + 0.59 * mix(s1, w1, deep) + 0.11 * mix(s2, w2, deep);
        const kk = 0.94 + 0.14 * clamp(lum * 2.4 - 1.05, 0, 1);
        const shallow = [0.44, 0.57, 0.55], deepC = [0.2, 0.33, 0.41];
        r = mix(shallow[0], deepC[0], deep) * kk * S.sea[0];
        gg = mix(shallow[1], deepC[1], deep) * kk * S.sea[1];
        b = mix(shallow[2], deepC[2], deep) * kk * S.sea[2];
        const wave = clamp(0.35 + 0.65 * fbm(x * 3.2, z * 9, 5), 0, 1) * 0.1;
        r += wave; gg += wave; b += wave * 0.9;
        const edge = isLand ? clamp((rwL * 1.04 - rd) / (rwL * 0.2), 0, 1) * 0.16 : (1 - sm(0, 0.05, depth)) * 0.5;
        const foam = clamp(edge * (0.35 + 0.9 * n2), 0, 0.65);
        r = mix(r, 0.9, foam); gg = mix(gg, 0.94, foam); b = mix(b, 0.95, foam);
        if (isLand) { // 湖岸墨线，别像一张贴上去的蓝片
          const rim = clamp(1 - lakeA / 0.26, 0, 1) * 0.45;
          r = mix(r, 0.32, rim); gg = mix(gg, 0.42, rim); b = mix(b, 0.43, rim);
        }
      } else {
        const R = gridAt(envR, lon, lat), pl = plateaus(lon, lat);
        const dry = clamp(gridAt(envA, lon, lat) + pl.loess * 0.8 + pl.tibet * 0.55, 0, 1.3);
        const n3 = fbm(x * 0.9, z * 0.9, 31);
        const snowH = clamp(sm(S.snowA, S.snowA + 0.5, h) * S.snowK * (0.7 + 0.6 * n3), 0, 1.5);
        MW[0] = clamp(1 - snowH * 0.85, 0, 1) + clamp(dry * dry * 1.1 * (1 - sm(0.5, 1.0, slope)), 0, 1.1) * 0.4; // 草
        MW[1] = clamp(dry * dry * 1.1 * (1 - sm(0.5, 1.0, slope)), 0, 1.1) * 0.6 + clamp(1 - snowH * 0.85, 0, 1) * dry * 0.3; // 枯草
        MW[2] = clamp(sm(0.8, 1.7, slope) * 1.6 + sm(0.2, 0.8, R) * 1.4 + sm(2.4, 3.4, h) * 0.5, 0, 2.0); // 石
        MW[3] = snowH; // 雪
        MW[4] = clamp(sm(0.46, 0.72, n1) * (1 - dry * 0.9) * (1 - sm(1.6, 2.4, h)) * (0.55 + 0.55 * sm(35, 30, lat)), 0, 1); // 林
        MW[5] = clamp(gridAt(farmW, lon, lat) * 1.1 * (0.45 + 0.95 * n2), 0, 1) * (1 - sm(0.45, 0.9, slope)) * (1 - dry) * (1 - snowH * 0.6) * 0.75; // 田
        let sum = 0;
        for (let i = 0; i < 6; i++) sum += MW[i];
        if (sum < 1e-4) { MW[0] = 1; sum = 1; }
        // 底色是定好的颜料色，材质只出明度（笔触），这样是"画的"，不是"贴的照片"
        r = 0; gg = 0; b = 0;
        let used = 0;
        for (let i = 0; i < 6; i++) {
          const w = MW[i]; if (w <= 0.0005) continue;
          sample2(MAT[MATIDX[i]], x, z, MSCR[i], i * 137, i * 61);
          const lum = 0.3 * TMP[0] + 0.59 * TMP[1] + 0.11 * TMP[2];
          const k = 0.6 + 0.78 * clamp(lum, 0, 1), p = S[MATKEY[i]], base = BASE[MATKEY[i]];
          r += base[0] * k * p[0] * w; gg += base[1] * k * p[1] * w; b += base[2] * k * p[2] * w; used += w;
        }
        r /= used; gg /= used; b /= used;

        // 山体明暗：法线 (hx,1,hz)，光从西北，立体感略夸张
        const ex = 1.5, nx = -hx * ex, nz = -hz * ex, nl = Math.hypot(nx, 1, nz);
        const rel = (-0.6 * nx + 0.74 - 0.3 * nz) / nl - 0.74;
        let shade = clamp(1 + 0.3 * rel, 0.84, 1.16);
        shade *= 1 - 0.1 * sm(1.2, 2.8, slope);
        r *= shade; gg *= shade; b *= shade;
        const cool = clamp((1 - shade) * 0.9, 0, 0.4);
        r = r * (1 - 0.1 * cool) + 0.008 * cool; b = b * (1 + 0.08 * cool) + 0.018 * cool;
        r *= S.light[0]; gg *= S.light[1]; b *= S.light[2];
        r += S.warm; b -= S.warm * 0.7;
        const paper = 1 + (fbm(x * 26, z * 26, 7) - 0.5) * 0.07 + (vnoise(x * 110, z * 7, 17) - 0.5) * 0.025;
        r *= paper; gg *= paper; b *= paper;
        const lum = 0.3 * r + 0.59 * gg + 0.11 * b; // 收一点饱和度
        r = mix(r, lum, 0.05); gg = mix(gg, lum, 0.05); b = mix(b, lum, 0.05);
      }
      const oo = o * 3;
      rgb[oo] = clamp(r * 255, 0, 255); rgb[oo + 1] = clamp(gg * 255, 0, 255); rgb[oo + 2] = clamp(b * 255, 0, 255);
    }
    if ((py & 511) === 511) process.stdout.write(`\r  ${season} ${Math.round(py / H * 100)}%   `);
  }
  console.log(`\r  ${season} ground ${((Date.now() - t0) / 1000).toFixed(1)}s      `);
}

// 一个软笔触点（alpha 由距离决定，k 是边缘软度）
function dab(cx, cy, rad, col, al, soft = 1.2, mul = 0) {
  const x0 = Math.max(0, Math.floor(cx - rad - soft)), x1 = Math.min(W - 1, Math.ceil(cx + rad + soft));
  const y0 = Math.max(0, Math.floor(cy - rad - soft)), y1 = Math.min(H - 1, Math.ceil(cy + rad + soft));
  for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
    const d = Math.hypot(xx - cx, yy - cy); if (d > rad + soft) continue;
    const k = (d <= rad ? 1 : 1 - (d - rad) / soft) * al;
    const o = (yy * W + xx) * 3;
    if (mul) { // 罩染：只压暗偏色，底下笔触仍透出来
      rgb[o] *= 1 - k * (1 - col[0]); rgb[o + 1] *= 1 - k * (1 - col[1]); rgb[o + 2] *= 1 - k * (1 - col[2]);
    } else {
      const cr = col[0] * 255, cg = col[1] * 255, cb = col[2] * 255;
      rgb[o] = rgb[o] * (1 - k) + cr * k; rgb[o + 1] = rgb[o + 1] * (1 - k) + cg * k; rgb[o + 2] = rgb[o + 2] * (1 - k) + cb * k;
    }
  }
}
// 一条折线：按世界宽度换算成画面宽度（随透视缩放），taper 让上游收细
function stroke(pts, halfWorld, col, al, taper = 0.35, softK = 0.3, mulK = 0) {
  const N = Math.max(1, pts.length - 1);
  for (let i = 0; i < pts.length - 1; i++) {
    const [u1, v1, w1] = pts[i], [u2, v2, w2] = pts[i + 1];
    const len = Math.hypot(u2 - u1, v2 - v1), n = Math.max(1, Math.ceil(len / 2));
    for (let q = 0; q <= n; q++) {
      const t = q / n, u = u1 + (u2 - u1) * t, v = v1 + (v2 - v1) * t, w = w1 + (w2 - w1) * t;
      const g = (i + t) / N, k = mix(taper, 1, clamp(g / 0.45, 0, 1));
      const rad = (halfWorld * pts[i][3]) * k;
      if (u < frame.x0 - 40 || u > frame.x1 + 40 || v < frame.y0 - 40 || v > frame.y1 + 40) continue;
      dab(u - frame.x0, v - frame.y0, Math.max(0.7, rad), col, al, Math.max(1.6, rad * softK), mulK);
    }
  }
}

// 河：淡沙岸 → 细墨线 → 青绿水带（两头收尖）
// Catmull-Rom 插值，把稀疏折线抹成曲线，避免河身出折角
function smoothPts(list, n = 8) {
  const out = [];
  for (let i = 0; i < list.length - 1; i++) {
    const p0 = list[Math.max(0, i - 1)], p1 = list[i], p2 = list[i + 1], p3 = list[Math.min(list.length - 1, i + 2)];
    for (let q = 0; q < n; q++) {
      const t = q / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(list[list.length - 1]);
  return out;
}
function rivers() {
  const t0 = Date.now();
  const px = 1 / 118;
  for (const rv of RIVERS) {
    const pts = smoothPts(rv.pts, 6).map(([lon, lat]) => { const x = toX(lon), z = toZ(lat), y = hAt(x, z) + 0.01; return [...proj(x, y, z), scaleAt(x, y, z)]; });
    const half = rv.w * 0.22;
    stroke(pts, half + px * 7, [0.74, 0.7, 0.58], 0.05, 0.35, 2.4);
    stroke(pts, half + px * 2, [0.42, 0.48, 0.46], 0.07, 0.35, 1.6);
    stroke(pts, half * 0.9, [0.53, 0.7, 0.7], 0.3, 0.35, 1.6);
  }
  console.log(`  rivers ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

// 山脉：沿每条山脊线盖章，连成一道画出来的山
function ranges2() {
  const t0 = Date.now();
  for (const R of RANGES) {
    const big = R.h >= 0.85;
    const pts = R.pts.map(([lon, lat]) => { const x = toX(lon), z = toZ(lat), y = hAt(x, z); return [...proj(x, y, z), scaleAt(x, y, z)]; });
    const wWorld = R.r * 3.0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [u1, v1, w1] = pts[i], [u2, v2] = pts[i + 1];
      const wpx = wWorld * pts[i][3];
      if (wpx < 34) continue;
      const step = Math.max(40, wpx * 0.55), len = Math.hypot(u2 - u1, v2 - v1), n = Math.max(1, Math.round(len / step));
      for (let q = 0; q < n; q++) {
        const t = (q + 0.5) / n, u = u1 + (u2 - u1) * t, v = v1 + (v2 - v1) * t;
        if (u < frame.x0 - 300 || u > frame.x1 + 300 || v < frame.y0 - 300 || v > frame.y1 + 300) continue;
        const hv = hash(i * 13 + q * 7, 5, 43);
        const sz = wpx * (0.76 + 0.46 * hv), hpx = sz * (big ? 0.78 : 0.5) * (0.85 + 0.3 * R.h);
        stamp(big ? GLYPH.ridge : GLYPH.hill, u + (hv - 0.5) * wpx * 0.16, v + hpx * (0.03 + 0.14 * (hv - 0.5)), sz, hpx, big ? 0.56 + 0.24 * hv : 0.5 + 0.2 * hv, hv > 0.5 ? 1 : 0);
      }
    }
  }
  console.log(`  ranges ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

// 古地图符号（山、丘陵、树林）：正片叠底盖章，按缩放挑 mip 层，flip 让同一张图不重样
function stamp(sp, cx, cy, wPx, hPx, al = 0.9, flip = 0) {
  if (!sp) return;
  const bx = sp.box, bw = bx[2] - bx[0] + 1, bh = bx[3] - bx[1] + 1;
  const sc = Math.min(wPx / bw, hPx / bh), dw = bw * sc, dh = bh * sc;
  let lv = 0;
  while (lv < sp.mips.length - 1 && sp.mips[lv + 1].w * sc >= 420) lv++;
  const m = sp.mips[lv], s2 = m.w / TS;
  const x0 = cx - dw / 2, y0 = cy - dh;
  for (let yy = Math.floor(y0); yy < y0 + dh; yy++) for (let xx = Math.floor(x0); xx < x0 + dw; xx++) {
    const pxx = Math.floor(xx - frame.x0), pyy = Math.floor(yy - frame.y0);
    if (pxx < 0 || pyy < 0 || pxx >= W || pyy >= H) continue;
    const fx = (xx - x0) / dw, fy = (yy - y0) / dh;
    const su = (bx[0] + (flip ? (1 - fx) : fx) * bw) * s2, sv = (bx[1] + fy * bh) * s2;
    if (!(su >= 0 && sv >= 0 && su < m.w - 1 && sv < m.h - 1)) continue;
    const si = ((sv | 0) * m.w + (su | 0)) * 4, a = m.d[si + 3] / 255 * al;
    if (a < 0.03) continue;
    const o = (pyy * W + pxx) * 3;
    rgb[o] = rgb[o] * (1 - a) + rgb[o] * (m.d[si] / 255) * a;
    rgb[o + 1] = rgb[o + 1] * (1 - a) + rgb[o + 1] * (m.d[si + 1] / 255) * a;
    rgb[o + 2] = rgb[o + 2] * (1 - a) + rgb[o + 2] * (m.d[si + 2] / 255) * a;
  }
}

// 林：按同一套林权重撒小树符号，别把整片林画成平涂
function forests() {
  const t0 = Date.now();
  for (let lat = LAT0; lat < LAT0 + NY * GL; lat += 0.085) for (let lon = LON0; lon < LON0 + NX * GL; lon += 0.085) {
    const x = toX(lon), z = toZ(lat);
    if (x < meta.box[0] || x > meta.box[1] || z < meta.box[2] || z > meta.box[3]) continue;
    const h = hAt(x, z);
    if (h < SEA_Y + 0.02 || h > 1.9) continue;
    const slope = Math.hypot((hAt(x + 0.15, z) - hAt(x - 0.15, z)) / 0.3, (hAt(x, z + 0.15) - hAt(x, z - 0.15)) / 0.3);
    if (slope > 1.5) continue;
    const dry = clamp(gridAt(envA, lon, lat) + plateaus(lon, lat).loess * 0.8, 0, 1.3);
    const n1 = fbm(x * 1.7, z * 1.7, 11);
    const w = sm(0.5, 0.74, n1) * (1 - dry * 0.9) * (1 - sm(1.6, 2.4, h)) * (0.5 + 0.6 * sm(35, 30, lat));
    if (w < 0.22) continue;
    const hv = hash(Math.round(x * 37), Math.round(z * 37), 91);
    if (hv > w * 0.62) continue;
    const [u, v] = proj(x, h + 0.01, z);
    const sc = scaleAt(x, h, z);
    if (u < frame.x0 - 60 || u > frame.x1 + 60 || v < frame.y0 - 60 || v > frame.y1 + 60) continue;
    const sz = (0.55 + 0.35 * hv) * sc;
    stamp(GLYPH.forest, u, v, sz, sz * 0.72, 0.7, hv > 0.5 ? 1 : 0);
  }
  console.log(`  forests ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

function vignette() {
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const d = Math.min(Math.min(px, W - 1 - px) / W, Math.min(py, H - 1 - py) / H);
    if (d > 0.055) continue;
    const k = 1 - (1 - sm(0, 0.055, d)) * 0.1;
    const o = (py * W + px) * 3;
    rgb[o] *= k; rgb[o + 1] *= k; rgb[o + 2] *= k;
  }
}

function coastInk() {
  const copy = Uint8Array.from(land);
  for (let py = 2; py < H - 2; py++) for (let px = 2; px < W - 2; px++) {
    const o = py * W + px; if (!copy[o]) continue;
    if (copy[o + 2] && copy[o - 2] && copy[o + W * 2] && copy[o - W * 2]) continue;
    const oo = o * 3; rgb[oo] *= 0.6; rgb[oo + 1] *= 0.63; rgb[oo + 2] *= 0.66;
  }
}

function roads() {
  for (const r of flat.roads) {
    const p = r.p; if (!p || p.length < 4) continue;
    for (let i = 0; i < p.length - 2; i += 2) {
      const seg = (w, col, al) => {
        const x0 = p[i], y0 = p[i + 1], x1 = p[i + 2], y1 = p[i + 3];
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2));
        for (let q = 0; q <= n; q++) {
          const t = q / n, cx = x0 + (x1 - x0) * t - frame.x0, cy = y0 + (y1 - y0) * t - frame.y0;
          if (cx < -10 || cy < -10 || cx > W + 10 || cy > H + 10) continue;
          dab(cx, cy, w, col, al, 1.4);
        }
      };
      seg(1.8, [0.32, 0.25, 0.18], 0.26);
      seg(1.0, [0.82, 0.76, 0.64], 0.45);
    }
  }
}

function cities() {
  for (const c of CITY) {
    const sp = SPR[c.tier] ?? SPR.county; if (!sp) continue;

    const drawW = c.rx * 2.2;
    for (let yy = Math.floor(c.cy - c.ry * 1.5 - frame.y0); yy <= c.cy + c.ry * 1.1 - frame.y0; yy++) for (let xx = Math.floor(c.cx - c.rx * 1.5 - frame.x0); xx <= c.cx + c.rx * 1.5 - frame.x0; xx++) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const d = Math.hypot((xx + frame.x0 - c.cx) / (c.rx * 1.45), (yy + frame.y0 - c.cy) / (c.ry * 1.0));
      const k = Math.max(0, 1 - d) * 0.16; if (k <= 0) continue;
      const o = (yy * W + xx) * 3; rgb[o] *= 1 - k; rgb[o + 1] *= 1 - k; rgb[o + 2] *= 1 - k * 0.94;
    }
    stamp(sp, c.cx, c.cy + c.ry * 0.5, drawW, drawW * 2, 1);
  }
}

// ---------------- PNG ----------------
const crcTable = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = (buf) => { let c = -1; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
const writePNG = (file, w, h, rgba) => {
  const stride = 1 + w * 4, raw = Buffer.alloc(h * stride);
  const src = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  for (let y = 0; y < h; y++) src.copy(raw, y * stride + 1, y * w * 4, (y + 1) * w * 4);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
  writeFileSync(file, png);
  return png.length;
};

// ---------------- 主流程 ----------------
const seasons = SEASON === 'all' ? ['spring', 'summer', 'autumn', 'winter'] : [SEASON];
for (const s of seasons) {
  paint(s);
  ranges2();
  forests();
  coastInk();
  rivers();
  roads();
  cities();
  vignette();
  const rgba = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = alpha[i]; }
  const out = OUT && seasons.length === 1 ? OUT : join(OUTDIR, `${s}.png`);
  mkdirSync(dirname(out), { recursive: true });
  console.log(`  ${s} -> ${out} ${(writePNG(out, W, H, rgba) / 1048576).toFixed(1)}MB`);
}
if (!CROP && !OUT) {
  mkdirSync(OUTDIR, { recursive: true });
  copyFileSync(join(FLAT, 'board.json'), join(OUTDIR, 'board.json'));
  for (const f of readdirSync(FLAT)) if (/^towns.*\.(json|webp)$/.test(f)) copyFileSync(join(FLAT, f), join(OUTDIR, f));
  console.log('board.json + towns copied');
}
