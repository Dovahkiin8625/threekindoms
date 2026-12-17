// 重排战略图上的道路折线。原来的折线是 3D 沙盘烘焙出来的，缩到新底图上又抖又乱。
// 做法：把每条陆路的折线当成一根绳子——先拉直成两城之间的直线，再反复"绷紧 + 避开大海"，
// 得到一条自然弯曲的曲线；跨海航线（原折线海段占比高的）保留走向，只抹顺。
//   node tools/reroute_roads.mjs --map E:/tmp/wm_ai/cn_b.png --board assets/ai/sandtable/cg2d/board.json [--out ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const FF = 'D:/Program Files/ffmpeg-master-latest-win64-gpl-shared/bin/ffmpeg.exe';
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const MAP = arg('--map'), BOARD = arg('--board'), OUT = arg('--out', BOARD);
const KEEP_SEA = Number(arg('--keep-sea', 0.2));
const STEP = Number(arg('--step', 5));

const board = JSON.parse(readFileSync(BOARD, 'utf8'));
const [W, H] = board.size;
const S = 3; // 场 = 底图的 1/3
const gw = Math.round(W / S), gh = Math.round(H / S);
const r = spawnSync(FF, ['-v', 'error', '-i', MAP, '-vf', `scale=${gw}:${gh}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 29 });
if (r.status !== 0) throw new Error(String(r.stderr));
const px = Buffer.from(r.stdout);
const water = new Uint8Array(gw * gh);
for (let i = 0; i < gw * gh; i++) {
  const R = px[i * 3], G = px[i * 3 + 1], B = px[i * 3 + 2];
  water[i] = B > R + 22 && B > 62 && B >= G - 6 ? 1 : 0;
}
// 河也变蓝了：把陆地往外涨 12px（4 格），窄的河就被填平，只剩下真正的大海与海湾
const land2 = new Uint8Array(gw * gh).fill(1);
for (let i = 0; i < gw * gh; i++) land2[i] = water[i] ? 0 : 1;
for (let pass = 0; pass < 4; pass++) {
  const cp = Uint8Array.from(land2);
  for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
    const i = y * gw + x;
    if (!cp[i] && (cp[i - 1] || cp[i + 1] || cp[i - gw] || cp[i + gw])) land2[i] = 1;
  }
}
// 海的"压力场"：模糊过的海，用来把绳子往外推（梯度方向）
let F = Float32Array.from(land2, (v) => (v ? 0 : 1));
const landF = Float32Array.from(land2);
for (let pass = 0; pass < 6; pass++) {
  const n = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let s = 0, c = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
      s += F[ny * gw + nx]; c++;
    }
    n[y * gw + x] = s / c;
  }
  F = n;
}
const sample = (field, x, y) => {
  const gx = Math.min(gw - 1.001, Math.max(0, x / S)), gy = Math.min(gh - 1.001, Math.max(0, y / S));
  const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  const a = field[y0 * gw + x0], b = field[y0 * gw + x0 + 1], c = field[(y0 + 1) * gw + x0], d = field[(y0 + 1) * gw + x0 + 1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
};
const isWater = (x, y) => sample(water, x, y) > 0.5; // 细判用原图（河也算水，只用来标 sea 段）

// ---- 地形"崎岖度"：山林起伏大，路走平地和河谷。用局部亮度方差当代理 ----
const lum = new Float32Array(gw * gh);
for (let i = 0; i < gw * gh; i++) lum[i] = 0.3 * px[i * 3] + 0.59 * px[i * 3 + 1] + 0.11 * px[i * 3 + 2];
const rough = new Float32Array(gw * gh);
for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
  const i = y * gw + x;
  let m = 0, s2 = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m += lum[i + dy * gw + dx];
  m /= 9;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const d = lum[i + dy * gw + dx] - m; s2 += d * d; }
  rough[i] = Math.sqrt(s2 / 9);
}
const stepCost = (i) => 1 + Math.min(9, rough[i] * 0.55) + (land2[i] ? 0 : 42); // 海很贵（河已被 land2 填平）

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    this.k.push(key); this.v.push(val);
    let i = this.k.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= this.k[i]) break; this.swap(i, p); i = p; }
  }
  pop() {
    const key = this.k[0], top = this.v[0], last = this.k.pop(), lv = this.v.pop();
    if (this.k.length) {
      this.k[0] = last; this.v[0] = lv;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r2 = l + 1; let m = i;
        if (l < this.k.length && this.k[l] < this.k[m]) m = l;
        if (r2 < this.k.length && this.k[r2] < this.k[m]) m = r2;
        if (m === i) break; this.swap(i, m); i = m;
      }
    }
    return [key, top];
  }
  swap(a, b) { const t = this.k[a]; this.k[a] = this.k[b]; this.k[b] = t; const u = this.v[a]; this.v[a] = this.v[b]; this.v[b] = u; }
}

function route(sx, sy, tx, ty) {
  const n = gw * gh, g = new Float32Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), seen = new Uint8Array(n);
  const sIdx = sy * gw + sx, tIdx = ty * gw + tx;
  const h = (i) => { const x = i % gw, y = (i / gw) | 0; return Math.hypot(x - tx, y - ty) * 1.0; };
  const open = new Heap(); g[sIdx] = 0; open.push(h(sIdx), sIdx);
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
  while (open.size) {
    const [key, i] = open.pop();
    if (seen[i]) continue; seen[i] = 1;
    if (i === tIdx) break;
    if (key - h(i) > g[i] + 1e-6) continue;
    const x = i % gw, y = (i / gw) | 0;
    for (let d = 0; d < 8; d++) {
      const nx = x + DX[d], ny = y + DY[d];
      if (nx < 1 || ny < 1 || nx >= gw - 1 || ny >= gh - 1) continue;
      const j = ny * gw + nx, w = Math.hypot(DX[d], DY[d]) * stepCost(j);
      if (g[i] + w < g[j]) { g[j] = g[i] + w; from[j] = i; open.push(g[j] + h(j), j); }
    }
  }
  if (tIdx !== sIdx && from[tIdx] < 0) return null;
  const out = []; let cur = tIdx;
  while (cur >= 0) { out.push([cur % gw, (cur / gw) | 0]); cur = from[cur]; }
  return out.reverse().map(([x, y]) => [x * S, y * S]);
}


// ---- 折线工具 ----
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function resample(pts, step) {
  const out = [pts[0]]; let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = dist(a, b);
    if (L < 1e-6) continue;
    let t = (step - carry) / L;
    while (t <= 1) { out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); t += step / L; }
    carry = (carry + L) % step;
  }
  if (dist(out[out.length - 1], pts[pts.length - 1]) > step * 0.5) out.push(pts[pts.length - 1]);
  if (out.length < 2) out.push(pts[pts.length - 1]);
  return out;
}
function chaikin(pts, iters) {
  let p = pts;
  for (let k = 0; k < iters; k++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      q.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}
// 绳子：顺着寻路结果绷紧、绕开海，最后成为一条平滑的路
function rope(p0) {
  let p = resample(p0, 10);
  const n = p.length;
  for (let it = 0; it < 140; it++) {
    const q = p.map((v) => v.slice());
    for (let i = 1; i < n - 1; i++) {
      q[i][0] += 0.34 * ((p[i - 1][0] + p[i + 1][0]) / 2 - p[i][0]);
      q[i][1] += 0.34 * ((p[i - 1][1] + p[i + 1][1]) / 2 - p[i][1]);
      const f = sample(F, q[i][0], q[i][1]);
      if (f > 0.01) {
        const e = 6;
        const gx = sample(F, q[i][0] + e, q[i][1]) - sample(F, q[i][0] - e, q[i][1]);
        const gy = sample(F, q[i][0], q[i][1] + e) - sample(F, q[i][0], q[i][1] - e);
        const gl = Math.hypot(gx, gy) || 1;
        const push = Math.min(1, f * 2.2) * 12;
        q[i][0] -= gx / gl * push; q[i][1] -= gy / gl * push;
      }
    }
    p = q;
  }
  return p;
}

let rerouted = 0, kept = 0;
for (const road of board.roads) {
  const A = board.cities[road.a], B = board.cities[road.b];
  const pts = []; for (let i = 0; i < road.p.length; i += 2) pts.push([road.p[i], road.p[i + 1]]);
  const seaShare = (road.sea ?? []).filter(Boolean).length / Math.max(1, road.sea.length);
  let path;
  if (seaShare > KEEP_SEA) { // 海运：走向照旧，只把抖的线抹顺
    path = resample(chaikin(chaikin(pts, 2), 2), STEP); kept++;
  } else {
    const g = route(Math.round(A.cx / S), Math.round(A.cy / S), Math.round(B.cx / S), Math.round(B.cy / S));
    const seed = g && g.length > 2 ? [[A.cx, A.cy], ...g, [B.cx, B.cy]] : [[A.cx, A.cy], [B.cx, B.cy]];
    path = resample(chaikin(rope(seed), 2), STEP); rerouted++;
  }
  path[0] = [A.cx, A.cy]; path[path.length - 1] = [B.cx, B.cy];
  road.p = path.flatMap(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]);
  road.sea = path.map(([x, y]) => (sample(landF, x, y) < 0.5 ? 1 : 0)); // 只有大海算海：河是桥，一路走过去
}

writeFileSync(OUT, JSON.stringify(board));
console.log(`roads ${board.roads.length}: rerouted ${rerouted}, kept ${kept} -> ${OUT}`);
