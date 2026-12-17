// 直连道路：城池两两之间画直线；只有当直线会穿过别的城或压到别的路时，才轻微弯一下绕开。
// 用法：node tools/straighten_roads.mjs --map E:/tmp/wm_ai/cn_b.png --board assets/ai/sandtable/cg2d/board.json
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const MAP = arg('--map', 'E:/tmp/wm_ai/cn_b.png'), OUT = arg('--board', 'assets/ai/sandtable/cg2d/board.json');
const board = JSON.parse(readFileSync(OUT, 'utf8'));
const [W, H] = board.size;
const FF = 'D:/Program Files/ffmpeg-master-latest-win64-gpl-shared/bin/ffmpeg.exe';

// ---- 海：只看大局（河当陆地，路上照走不误）
const S = 3, gw = Math.ceil(W / S), gh = Math.ceil(H / S);
const r = spawnSync(FF, ['-v', 'error', '-i', MAP, '-vf', `scale=${gw}:${gh}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
if (r.status !== 0) throw new Error(String(r.stderr));
const px = Buffer.from(r.stdout);
const water = new Uint8Array(gw * gh);
for (let i = 0; i < gw * gh; i++) {
  const R = px[i * 3], G = px[i * 3 + 1], B = px[i * 3 + 2];
  water[i] = B > R + 22 && B > 62 && B >= G - 6 ? 1 : 0;
}
const sea = Uint8Array.from(water);
for (let pass = 0; pass < 4; pass++) {
  const cp = Uint8Array.from(sea);
  for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
    const i = y * gw + x;
    if (!cp[i] && (cp[i - 1] || cp[i + 1] || cp[i - gw] || cp[i + gw])) sea[i] = 0;
  }
}
const seaAt = (x, y) => { const gx = Math.min(gw - 1, Math.max(0, Math.round(x / S))), gy = Math.min(gh - 1, Math.max(0, Math.round(y / S))); return sea[gy * gw + gx] === 1; };

// ---- 候选：直线优先，不行就轻微外弓
const cities = board.cities;
const STEP = 6;
const seg = (x0, y0, x1, y1) => [x0, y0, x1, y1];
const arc = (A, B, d) => { // d=0 就是纯直线；否则以中点为控制点的二次曲线，最大偏移 d
  const mx = (A.cx + B.cx) / 2, my = (A.cy + B.cy) / 2;
  const dx = B.cx - A.cx, dy = B.cy - A.cy, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L, cx = mx + nx * 2 * d, cy = my + ny * 2 * d;
  const n = Math.max(2, Math.ceil(L / STEP)), out = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
    out.push([a * A.cx + b * cx + c * B.cx, a * A.cy + b * cy + c * B.cy]);
  }
  return out;
};
const crosses = (p, q, r2, s2) => { // 严格相交（端点相接不算）
  const d = (ax, ay, bx, by) => ax * by - ay * bx;
  const rdx = q[0] - p[0], rdy = q[1] - p[1], sdx = s2[0] - r2[0], sdy = s2[1] - r2[1];
  const den = d(rdx, rdy, sdx, sdy);
  if (Math.abs(den) < 1e-9) return false;
  const t = d(r2[0] - p[0], r2[1] - p[1], sdx, sdy) / den, u = d(r2[0] - p[0], r2[1] - p[1], rdx, rdy) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
};
// 已铺下的路段，按格子索引，查起来快
const CELL = 96, hash = new Map();
const key = (gx, gy) => gx * 100000 + gy;
const addSeg = (s, id) => {
  const x0 = Math.floor(Math.min(s[0], s[2]) / CELL), x1 = Math.floor(Math.max(s[0], s[2]) / CELL);
  const y0 = Math.floor(Math.min(s[1], s[3]) / CELL), y1 = Math.floor(Math.max(s[1], s[3]) / CELL);
  for (let gx = x0 - 1; gx <= x1 + 1; gx++) for (let gy = y0 - 1; gy <= y1 + 1; gy++) {
    const k = key(gx, gy); if (!hash.has(k)) hash.set(k, []); hash.get(k).push({ s, id });
  }
};
const near = (p, q) => {
  const x0 = Math.floor(Math.min(p[0], q[0]) / CELL), x1 = Math.floor(Math.max(p[0], q[0]) / CELL);
  const y0 = Math.floor(Math.min(p[1], q[1]) / CELL), y1 = Math.floor(Math.max(p[1], q[1]) / CELL);
  const out = [];
  for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) { const l = hash.get(key(gx, gy)); if (l) for (const e of l) out.push(e); }
  return out;
};
const hits = (pts, except) => { // 和已有道路的交点个数
  let n = 0;
  for (let i = 0; i < pts.length - 1; i++) for (const e of near(pts[i], pts[i + 1])) {
    if (e.id === except) continue;
    if (crosses(pts[i], pts[i + 1], [e.s[0], e.s[1]], [e.s[2], e.s[3]])) n++;
  }
  return n;
};
const throughCity = (pts, A, B) => { // 从别的城头上碾过去
  for (const c of cities) {
    if (c === A || c === B) continue;
    for (const [x, y] of pts) if (Math.hypot((x - c.cx) / (c.rx * 1.25), (y - c.cy) / (c.ry * 1.25)) < 1) return true;
  }
  return false;
};

// 短的路优先，它最像"相邻两城"，最该是直的
const list = board.roads.map((rd, i) => {
  const seaShare = (rd.sea ?? []).filter(Boolean).length / Math.max(1, rd.sea?.length ?? 1);
  return { rd, i, A: cities[rd.a], B: cities[rd.b], seaLane: seaShare > 0.15 }; // 原本就走水路的（如辽东–青州）才标海，其余过河过湖都当桥
})
  .map((e) => ({ ...e, L: Math.hypot(e.B.cx - e.A.cx, e.B.cy - e.A.cy) }))
  .sort((x, y) => x.L - y.L);

let straight = 0, bent = 0, bad = 0;
const NEAR = [0, 18, -18, 34, -34, 54, -54, 78, -78, 104, -104];
const FAR = [130, -130, 160, -160, 195, -195, 235, -235, 280, -280];
const score = (e, d) => {
  const pts = arc(e.A, e.B, d);
  let n = 0;
  for (let i = 0; i < pts.length - 1; i++) n += hits([pts[i], pts[i + 1]], e.i);
  const city = throughCity(pts, e.A, e.B);
  return { pts, d, n, city };
};
for (const e of list) {
  // 先试小弯：能不弯就不弯
  let best = score(e, 0), bestCost = 40 * best.n + (best.city ? 200 : 0);
  for (const d of NEAR) {
    const c = score(e, d), cost = Math.abs(d) / 10 + 40 * c.n + (c.city ? 200 : 0);
    if (cost < bestCost) { bestCost = cost; best = c; }
    if (cost < 0.001) break;
  }
  // 还是压着别的路，就许它绕远一点，只要能干净地穿过去
  if (best.n > 0 || best.city) for (const d of FAR) {
    const c = score(e, d), cost = Math.abs(d) / 14 + 26 * c.n + (c.city ? 200 : 0);
    if (cost < bestCost) { bestCost = cost; best = c; }
    if (cost <= Math.abs(d) / 14) break;
  }
  const pts = best.pts;
  if (best.d === 0) straight++; else if (best.n === 0) bent++; else bad++;
  e.rd.p = pts.flatMap(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]);
  e.rd.sea = e.seaLane ? pts.map(([x, y]) => (seaAt(x, y) ? 1 : 0)) : pts.map(() => 0);
  for (let i = 0; i < pts.length - 1; i++) addSeg(seg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]), e.i);
}
writeFileSync(OUT, JSON.stringify(board));
console.log(`roads ${board.roads.length}: straight ${straight}, bent-clean ${bent}, still-crossing ${bad} -> ${OUT}`);


