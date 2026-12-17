// 把 ComfyUI 生成的城池图标合成到地形图上（纯 Node + ffmpeg 做 PNG 编解码）
// node compose_map.mjs --map <地形png> --out <成图png> --board <board.json> --s <缩放> --ox <x偏移> --oy <y偏移>
//   [--w 3328 --h 1664] [--sprites E:/tmp/wm_ai] [--cap castle_capital --major castle_major --county castle_county]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';

const FF = 'D:/Program Files/ffmpeg-master-latest-win64-gpl-shared/bin/ffmpeg.exe';
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };

const MAP = arg('--map'), OUT = arg('--out'), BOARD = arg('--board');
const S = Number(arg('--s', 1)), OXX = Number(arg('--ox', 0)), OYY = Number(arg('--oy', 0));
const SX = Number(arg('--sx', S)), SY = Number(arg('--sy', S));
const SPR = arg('--sprites', 'E:/tmp/wm_ai');
const NAMES = { capital: arg('--cap', 'castle_capital'), major: arg('--major', 'castle_major'), county: arg('--county', 'castle_county') };
const SZ = (k, d) => Number(arg('--size-' + k, d));
const SIZE = { capital: SZ('cap', 0), major: SZ('major', 0), county: SZ('county', 0) };

const probe = (p) => spawnSync(FF.replace(/ffmpeg\.exe$/, 'ffprobe.exe'), ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', p], { encoding: 'utf8', maxBuffer: 1 << 20 }).stdout.trim().split(',').map(Number);
const decode = (p, w, h, vf) => {
  const a = ['-v', 'error', '-i', p];
  if (vf) a.push('-vf', vf); else a.push('-vf', `scale=${w}:${h}:flags=lanczos`);
  a.push('-f', 'rawvideo', '-pix_fmt', 'rgba', '-');
  const r = spawnSync(FF, a, { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`decode ${p}: ${r.stderr}`);
  return Buffer.from(r.stdout);
};
const encode = (buf, w, h, out) => {
  mkdirSync(dirname(out), { recursive: true });
  const r = spawnSync(FF, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', '-', '-c:v', 'png', out], { input: buf, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`encode: ${r.stderr}`);
};

// ---- 画布：地形图按目标尺寸解码 ----
const board = JSON.parse(readFileSync(BOARD, 'utf8'));
const W = Number(arg('--w', Math.round(board.size[0] * S + OXX * 2)));
const H = Number(arg('--h', Math.round(board.size[1] * S + OYY * 2)));
const map = decode(MAP, W, H);
console.log(`canvas ${W}x${H} from ${MAP}`);

// ---- 白底图标：从画面四边的白开始泛洪，只把"连通的白背景"抠掉（城内的浅色地面不会被误抠成透明）----
//      泛洪边界做 1px 内缩 + 邻域羽化，去掉白边；不透明的部分一律实心。
const keyWhite = (buf, w, h) => {
  const near = (i) => { // 纯白或近白的浅灰（软阴影也吃进来）
    const r = buf[i * 4], g = buf[i * 4 + 1], b = buf[i * 4 + 2];
    const mn = Math.min(r, g, b), mx = Math.max(r, g, b);
    return mn >= 225 && mx - mn <= 14;
  };
  const bg = new Uint8Array(w * h), q = new Int32Array(w * h); let head = 0, tail = 0;
  const push = (i) => { if (!bg[i] && near(i)) { bg[i] = 1; q[tail++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (head < tail) {
    const i = q[head++], x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i + w < w * h) push(i + w);
  }
  const a = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) a[i] = bg[i] ? 0 : 1;
  // 贴着背景的一圈半透明，边缘不生硬
  const soft = Float32Array.from(a);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!a[i]) continue;
    let n = 0; for (const j of [i - 1, i + 1, i - w, i + w]) if (!a[j]) n++;
    if (n) soft[i] = n >= 3 ? 0.15 : n === 2 ? 0.45 : 0.75;
  }
  const out = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    out[i * 4] = buf[i * 4]; out[i * 4 + 1] = buf[i * 4 + 1]; out[i * 4 + 2] = buf[i * 4 + 2];
    out[i * 4 + 3] = Math.round(soft[i] * 255);
  }
  return out;
};
const resize = (src, sw, sh, dw, dh) => {
  const out = Buffer.alloc(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(sh - 1, (y + 0.5) * sh / dh - 0.5), y0 = Math.max(0, Math.floor(sy)), y1 = Math.min(sh - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(sw - 1, (x + 0.5) * sw / dw - 0.5), x0 = Math.max(0, Math.floor(sx)), x1 = Math.min(sw - 1, x0 + 1), fx = sx - x0;
      for (let c = 0; c < 4; c++) {
        const p00 = src[(y0 * sw + x0) * 4 + c], p10 = src[(y0 * sw + x1) * 4 + c], p01 = src[(y1 * sw + x0) * 4 + c], p11 = src[(y1 * sw + x1) * 4 + c];
        out[(y * dw + x) * 4 + c] = Math.round((p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy);
      }
    }
  }
  return out;
};

const sprites = {};
for (const tier of Object.keys(NAMES)) {
  const p = `${SPR}/${NAMES[tier]}.png`;
  if (!existsSync(p)) { console.log(`miss ${tier} ${p}`); continue; }
  const [w, h] = probe(p);
  sprites[tier] = { w, h, raw: keyWhite(decode(p, w, h), w, h) };
}

// ---- 合成：先一层柔和投影，再画图标（底边落在城点稍上方）----
const blend = (dst, i, r, g, b, a) => {
  const ia = 1 - a;
  dst[i * 4] = Math.round(dst[i * 4] * ia + r * a);
  dst[i * 4 + 1] = Math.round(dst[i * 4 + 1] * ia + g * a);
  dst[i * 4 + 2] = Math.round(dst[i * 4 + 2] * ia + b * a);
  dst[i * 4 + 3] = 255;
};
let placed = 0;
for (const c of board.cities) {
  const tier = c.rx >= 100 ? 'capital' : c.rx >= 78 ? 'major' : 'county';
  const sp = sprites[tier] || sprites.county || sprites.major || sprites.capital;
  if (!sp) continue;
  const size = SIZE[tier] ? Math.round(SIZE[tier] * (W / 3616)) : Math.round(W * (tier === 'capital' ? 0.047 : tier === 'major' ? 0.037 : 0.029));
  const cx = OXX + c.cx * SX, cy = OYY + c.cy * SY;
  // 投影
  const sr = size * 0.40;
  for (let y = Math.floor(cy - sr * 0.5); y <= cy + sr * 0.55; y++) {
    for (let x = Math.floor(cx - sr); x <= cx + sr; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const d = Math.hypot((x - cx) / sr, (y - cy + sr * 0.05) / (sr * 0.5));
      if (d > 1) continue;
      blend(map, y * W + x, 14, 22, 16, 0.30 * (1 - d) ** 1.7);
    }
  }
  // 图标：底边压在城点上
  const spr = resize(sp.raw, sp.w, sp.h, size, size);
  const x0 = Math.round(cx - size / 2), y0 = Math.round(cy - size + size * 0.22);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = x0 + x, py = y0 + y;
    if (px < 0 || py < 0 || px >= W || py >= H) continue;
    const a = spr[(y * size + x) * 4 + 3] / 255;
    if (a < 0.02) continue;
    blend(map, py * W + px, spr[(y * size + x) * 4], spr[(y * size + x) * 4 + 1], spr[(y * size + x) * 4 + 2], a);
  }
  placed++;
}
encode(map, W, H, OUT);
console.log(`composited ${placed} cities -> ${OUT}`);

