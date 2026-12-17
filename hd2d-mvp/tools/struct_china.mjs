// 生成"华北/华中/华南大陆"的布局锚图（供 ComfyUI qwen edit 重绘成 CG 地形图）：
//   node tools/struct_china.mjs --board assets/ai/sandtable/cg2d/board.json --out E:/tmp/struct_cn.png
// 用 30 城的真实经纬度拟合 经纬→棋盘像素 的仿射，再按真实海岸线/山脉/江河画一张平面示意图：
// 西、北是连着画外的陆地（西域沙海、蒙古草原、东北），只有东边和南边是海。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';

const FF = 'D:/Program Files/ffmpeg-master-latest-win64-gpl-shared/bin/ffmpeg.exe';
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const BOARD = arg('--board', 'E:/project/threekindoms/hd2d-mvp/assets/ai/sandtable/cg2d/board.json');
const OUT = arg('--out', 'E:/tmp/struct_cn.png');
const MAP = arg('--base', 'E:/project/threekindoms/hd2d-mvp/data/base-map.json');

const board = JSON.parse(readFileSync(BOARD, 'utf8'));
const base = JSON.parse(readFileSync(MAP, 'utf8'));
const W = board.size[0], H = board.size[1];

// ---- 最小二乘拟合 cx = a·lon + b·lat + c，cy = d·lon + e·lat + f ----
function fit(rows, ys) {
  const n = rows.length;
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], rhs = [0, 0, 0];
  rows.forEach((r, i) => {
    const v = [r[0], r[1], 1];
    for (let p = 0; p < 3; p++) { for (let q = 0; q < 3; q++) A[p][q] += v[p] * v[q]; rhs[p] += v[p] * ys[i]; }
  });
  // 3×3 高斯消元
  for (let i = 0; i < 3; i++) {
    let piv = i; for (let r = i + 1; r < 3; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
    [A[i], A[piv]] = [A[piv], A[i]]; [rhs[i], rhs[piv]] = [rhs[piv], rhs[i]];
    const dg = A[i][i];
    for (let c2 = i; c2 < 3; c2++) A[i][c2] /= dg; rhs[i] /= dg;
    for (let r = 0; r < 3; r++) if (r !== i) { const f2 = A[r][i]; for (let c2 = i; c2 < 3; c2++) A[r][c2] -= f2 * A[i][c2]; rhs[r] -= f2 * rhs[i]; }
  }
  return rhs;
}
const rows = base.cities.map((c) => [c.lon, c.lat]);
const fx = fit(rows, board.cities.map((c) => c.cx)), fy = fit(rows, board.cities.map((c) => c.cy));
const P = (lon, lat) => [fx[0] * lon + fx[1] * lat + fx[2], fy[0] * lon + fy[1] * lat + fy[2]];
let worst = 0;
base.cities.forEach((c, i) => { const [x, y] = P(c.lon, c.lat); worst = Math.max(worst, Math.hypot(x - board.cities[i].cx, y - board.cities[i].cy)); });
console.log(`fit ${W}x${H}, worst city error ${worst.toFixed(1)}px`);

// ---- 画布 ----
const buf = Buffer.alloc(W * H * 3);
const put = (x, y, r, g, b) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 3; buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; };
const LAND = [201, 184, 138], LAND_S = [156, 176, 116], DESERT = [214, 196, 150], PLATEAU = [168, 160, 132], SEA = [109, 143, 165], SEA_D = [78, 112, 138], SAND = [226, 212, 172];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * 3;
  // 东南越绿、西北越黄
  const t = Math.min(1, Math.max(0, ((x / W) * 0.55 + (1 - y / H) * 0.45)));
  const r = LAND[0] + (LAND_S[0] - LAND[0]) * t, g = LAND[1] + (LAND_S[1] - LAND[1]) * t, b = LAND[2] + (LAND_S[2] - LAND[2]) * t;
  buf[i] = r; buf[i + 1] = g; buf[i + 2] = b;
}
// 西北沙海、西南高原
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const lon = (x - fx[2]) / fx[0], lat = (y - fy[2]) / fy[1];
  if (lat > 37 && lon < 105) { const k = Math.min(1, (105 - lon) / 6) * Math.min(1, (lat - 37) / 3); for (let c = 0; c < 3; c++) buf[(y * W + x) * 3 + c] = buf[(y * W + x) * 3 + c] * (1 - k) + DESERT[c] * k; }
  if (lat < 35 && lon < 103) { const k = Math.min(1, (103 - lon) / 5) * Math.min(1, (35 - lat) / 3); for (let c = 0; c < 3; c++) buf[(y * W + x) * 3 + c] = buf[(y * W + x) * 3 + c] * (1 - k) + PLATEAU[c] * k; }
}

// ---- 多边形填充（扫描线）----
function fillPoly(pts, col) {
  const ys = pts.map((p) => p[1]); const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)));
  for (let y = y0; y <= y1; y++) {
    const xs = [];
    for (let i = 0, n = pts.length; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.round(xs[i])); x <= Math.min(W - 1, Math.round(xs[i + 1])); x++) put(x, y, ...col);
  }
}
const line = (pts, col, w = 2) => {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
    for (let s = 0; s <= n; s++) {
      const x = x0 + (x1 - x0) * s / n, y = y0 + (y1 - y0) * s / n;
      for (let dy = -w; dy <= w; dy++) for (let dx = -w; dx <= w; dx++) if (dx * dx + dy * dy <= w * w) put(x + dx, y + dy, ...col);
    }
  }
};

// ---- 海岸线（真实经纬度折线）----
const coast = [
  [124.3, 44.5], [124.4, 43.0], [124.3, 41.5], [123.4, 40.9], [122.0, 40.9], [121.2, 40.8], [120.2, 40.1],
  [118.9, 39.1], [117.9, 38.4], [118.6, 38.1], [119.0, 37.8], [119.9, 37.8], [120.9, 37.9], [121.9, 37.5],
  [122.6, 37.4], [122.3, 36.8], [121.2, 36.1], [120.0, 35.4], [119.4, 34.9], [120.0, 34.3], [120.9, 33.4],
  [121.6, 32.6], [121.9, 31.4], [121.3, 30.6], [121.8, 29.9], [121.5, 28.6], [120.9, 27.9], [120.2, 27.0],
  [119.9, 26.3], [119.0, 25.3], [118.2, 24.5], [117.2, 23.6], [115.4, 22.9], [114.4, 22.6], [113.2, 22.1],
  [111.8, 21.6], [110.6, 21.2], [110.2, 20.3], [109.8, 21.2], [109.0, 21.5], [108.2, 21.4], [107.2, 20.6],
  [106.2, 19.6], [105.2, 18.2],
];
const coastPx = coast.map(([lo, la]) => P(lo, la));
// 海：海岸线以东/以南，一直铺到画外
const seaPoly = [...coastPx, P(160, 8), P(160, 52), P(124.3, 46), coastPx[0]];
fillPoly(seaPoly, SEA);
// 浅海：沿岸向海一侧的一条浅滩
fillPoly([...coastPx, ...coastPx.slice().reverse().map((p) => [p[0] + 30, p[1] + 30])], [126, 168, 178]);
line(coastPx, SAND, 3);

// ---- 江河 ----
const huang = [[96.5, 34.8], [100.5, 36.0], [103.0, 36.1], [105.0, 37.4], [106.8, 39.3], [108.5, 40.6], [110.5, 40.0],
  [110.8, 37.8], [110.4, 35.5], [111.5, 34.8], [113.5, 34.9], [115.5, 35.4], [117.0, 36.3], [118.2, 37.4], [119.0, 37.8]];
const chang = [[97.0, 33.0], [100.0, 30.0], [102.5, 28.5], [104.5, 28.9], [106.5, 29.6], [108.5, 30.6], [110.5, 30.4],
  [112.5, 30.3], [114.5, 30.6], [116.5, 30.5], [118.5, 31.2], [120.5, 31.9], [121.9, 31.4]];
line(huang.map(([a, b]) => P(a, b)), [78, 138, 176], 4);
line(chang.map(([a, b]) => P(a, b)), [78, 146, 182], 5);
// 洞庭、鄱阳
for (const [lo, la, r] of [[112.8, 29.3, 16], [116.3, 29.1, 13], [120.2, 31.3, 12]]) {
  const [cx, cy] = P(lo, la);
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) put(cx + x, cy + y, 92, 152, 186);
}

// ---- 山脉（三角叠成的脊）----
const ridges = [
  [[78, 43], [86, 43.5], [92, 43.2]],           // 天山
  [[80, 36], [88, 36], [96, 35.5]],             // 昆仑
  [[96, 38], [102, 38], [104, 37]],             // 祁连
  [[103, 33], [108, 33.6], [112, 33.6]],        // 秦岭
  [[111.5, 40.5], [113.5, 38], [114.0, 35.5]],  // 太行
  [[115, 41.5], [118, 41.0], [120, 40.6]],      // 燕山
  [[106, 25.5], [111, 25.0], [116, 25.3]],      // 五岭
  [[106, 30.5], [109, 30.0], [111, 29.5]],      // 大巴/巫山
  [[117.5, 27.5], [119, 26.0]],                 // 武夷
  [[101, 26], [104, 25.5]],                     // 云贵
  [[99, 32], [102, 31]],                        // 横断
];
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
for (const ridge of ridges) {
  const px = ridge.map(([a, b]) => P(a, b));
  for (let i = 0; i + 1 < px.length; i++) {
    const [x0, y0] = px[i], [x1, y1] = px[i + 1], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 26);
    for (let s = 0; s <= n; s++) {
      const cx = x0 + (x1 - x0) * s / n + (rnd() - 0.5) * 18, cy = y0 + (y1 - y0) * s / n + (rnd() - 0.5) * 16;
      const h = 16 + rnd() * 18, w = 12 + rnd() * 14;
      for (let y = -h; y <= 0; y++) {
        const k = 1 + y / h, half = w * k;
        for (let x = -half; x <= half; x++) {
          const sh = 0.72 + 0.28 * (1 + y / h);
          put(cx + x, cy + y, 126 * sh, 118 * sh, 96 * sh);
        }
      }
    }
  }
}

// ---- 写 PNG ----
mkdirSync(dirname(OUT), { recursive: true });
const r = spawnSync(FF, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', '-c:v', 'png', OUT], { input: buf, maxBuffer: 1 << 30 });
if (r.status !== 0) throw new Error(String(r.stderr));
writeFileSync(OUT.replace(/\.png$/, '.json'), JSON.stringify({ W, H, fx, fy }));
console.log(`wrote ${OUT}`);
