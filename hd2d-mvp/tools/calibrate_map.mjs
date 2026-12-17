// 让 board.json 的城市坐标落到新的大地图（无城池的宽屏地形图）上：
//   node calibrate_map.mjs --map <地形png> --board <旧board.json> --out <新board.json> --ox 695.385 --sx 0.601664 --sy 0.607086 [--snap 120]
// 变换 = 旧棋盘坐标 × (sx,sy) + (ox,oy)；再把每个城点吸到最近的一块"扎实的陆地"上（离海 ≥ ~20px），
// 道路折线随之平移，端点跟到吸过之后的城点，标签/旗帜保持相对城点的偏移。
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const FF = 'D:/Program Files/ffmpeg-master-latest-win64-gpl-shared/bin/ffmpeg.exe';
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };

const MAP = arg('--map'), BOARD = arg('--board'), OUT = arg('--out');
const OXX = Number(arg('--ox', 0)), OYY = Number(arg('--oy', 0));
const SX = Number(arg('--sx', 1)), SY = Number(arg('--sy', 1));
const SNAP = Number(arg('--snap', 130)), INLAND = Number(arg('--inland', 58));

const probe = (p) => spawnSync(FF.replace(/ffmpeg\.exe$/, 'ffprobe.exe'), ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', p], { encoding: 'utf8' }).stdout.trim().split(',').map(Number);
const [W, H] = probe(MAP);
const r = spawnSync(FF, ['-v', 'error', '-i', MAP, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 30 });
if (r.status !== 0) throw new Error(String(r.stderr));
const px = Buffer.from(r.stdout);
console.log(`map ${W}x${H}`);

// 海：蓝明显大于红；河湖也是蓝，但它们窄，后来被"离海足够远"筛掉一部分
const sea = new Uint8Array(W * H);
for (let i = 0, n = W * H; i < n; i++) {
  const R = px[i * 3], G = px[i * 3 + 1], B = px[i * 3 + 2];
  sea[i] = B > R + 22 && B > 62 && B >= G - 6 ? 1 : 0;
}

// 每个像素到"海"的（棋盘）距离，BFS
const dist = new Uint16Array(W * H).fill(65535);
const q = new Int32Array(W * H); let head = 0, tail = 0;
for (let i = 0; i < W * H; i++) if (sea[i]) { dist[i] = 0; q[tail++] = i; }
while (head < tail) {
  const i = q[head++], d = dist[i] + 1, x = i % W;
  if (x > 0 && dist[i - 1] > d) { dist[i - 1] = d; q[tail++] = i - 1; }
  if (x < W - 1 && dist[i + 1] > d) { dist[i + 1] = d; q[tail++] = i + 1; }
  if (i >= W && dist[i - W] > d) { dist[i - W] = d; q[tail++] = i - W; }
  if (i + W < W * H && dist[i + W] > d) { dist[i + W] = d; q[tail++] = i + W; }
}

// 雪山也当"不该落城"：雪=三通道都很亮
const bad = (x, y) => {
  if (x < 4 || y < 4 || x >= W - 4 || y >= H - 4) return true;
  const i = y * W + x, d = dist[i];
  if (d < INLAND) return true;
  const R = px[i * 3], G = px[i * 3 + 1], B = px[i * 3 + 2];
  return R > 205 && G > 205 && B > 205; // 雪顶
};

const snap = (x, y) => {
  const x0 = Math.round(x), y0 = Math.round(y);
  if (!bad(x0, y0)) return { x: x0, y: y0, d: 0 };
  let best = null;
  for (let rad = 4; rad <= SNAP; rad += 2) {
    for (let a = 0; a < 360; a += 6) {
      const th = a * Math.PI / 180, sx = Math.round(x0 + Math.cos(th) * rad), sy = Math.round(y0 + Math.sin(th) * rad);
      if (bad(sx, sy)) continue;
      const d = Math.hypot(sx - x, sy - y);
      if (!best || d < best.d) best = { x: sx, y: sy, d };
    }
    if (best) return best;
  }
  return { x: x0, y: y0, d: 0 };
};

const board = JSON.parse(readFileSync(BOARD, 'utf8'));
const S = { x: SX, y: SY };
const tx = (x) => OXX + x * S.x, ty = (y) => OYY + y * S.y;

const moved = new Map();
for (const c of board.cities) {
  const ox = c.cx, oy = c.cy, nx = tx(ox), ny = ty(oy), s = snap(nx, ny);
  const d = { nx: s.x, ny: s.y, dx: s.x - nx, dy: s.y - ny };
  moved.set(c.id, d);
  console.log(`${String(c.id).padStart(3)} ${c.name ?? ''} ${ox.toFixed(0)},${oy.toFixed(0)} -> ${nx.toFixed(0)},${ny.toFixed(0)} => ${s.x},${s.y} (${d.dx.toFixed(0)},${d.dy.toFixed(0)})`);
  c.cx = s.x; c.cy = s.y;
  c.flag = [s.x + (c.flag[0] - ox) * S.x, s.y + (c.flag[1] - oy) * S.y];
  c.tag = [s.x + (c.tag[0] - ox) * S.x, s.y + (c.tag[1] - oy) * S.y];
  c.rx = +(c.rx * Math.abs(S.x)).toFixed(1); c.ry = +(c.ry * Math.abs(S.y)).toFixed(1);
}

for (const rd of board.roads) {
  const A = moved.get(rd.a), Bm = moved.get(rd.b);
  const p = rd.p.slice();
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1); // 沿折线把两端被吸走的位移摊开
    const dx = (A ? A.dx * (1 - t) : 0) + (Bm ? Bm.dx * t : 0);
    const dy = (A ? A.dy * (1 - t) : 0) + (Bm ? Bm.dy * t : 0);
    p[i * 2] = +(tx(p[i * 2]) + dx).toFixed(1);
    p[i * 2 + 1] = +(ty(p[i * 2 + 1]) + dy).toFixed(1);
  }
  rd.p = p;
}

board.size = [W, H];
board.bounds = { x0: 0, y0: 0, x1: W, y1: H };
writeFileSync(OUT, JSON.stringify(board));
console.log(`wrote ${OUT} size ${W}x${H}`);

