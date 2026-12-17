// 战略大地图「结构图」：正上方俯视（无倾斜、无透视），只画色块与位置，交给 ComfyUI 重绘成手绘地图。
// node tools/struct_worldmap.mjs [--out 文件.png] [--w 1024]
// 输出像素与 flat/board.json 的画布严格对齐（城邑用棋盘已有的 cx,cy，道路用棋盘已有的折线），
// 所以 ComfyUI 重绘后只要不大改布局，城邑标签、部队、道路就仍然落在图上正确的位置。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RIVERS, LAKES, RANGES, isLand } from '../src/china.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FLAT = join(ROOT, 'assets/ai/sandtable/flat');
const SAND = join(ROOT, 'assets/ai/sandtable/board');
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };

const flat = JSON.parse(readFileSync(join(FLAT, 'board.json'), 'utf8'));
const meta = JSON.parse(readFileSync(join(SAND, 'board.json'), 'utf8'));

// 棋盘像素 ↔ 世界坐标：用 30 座城做一次线性拟合（正俯视，不取高度、不取透视）
const toX = (lon) => (lon - 111.5) * 0.9, toZ = (lat) => -(lat - 31.5);
const lonOf = (x) => x / 0.9 + 111.5, latOf = (z) => 31.5 - z;
const FIT = (() => {
  const byId = new Map(flat.cities.map((c) => [c.id, c]));
  let n = 0, sx = 0, su = 0, sz = 0, sv = 0, sxx = 0, sxu = 0, szz = 0, szv = 0;
  for (const c of meta.cities) {
    const f = byId.get(c.id); if (!f) continue;
    n++; sx += c.mx; su += f.cx; sxx += c.mx * c.mx; sxu += c.mx * f.cx;
    sz += c.mz; sv += f.cy; szz += c.mz * c.mz; szv += c.mz * f.cy;
  }
  const b = (n * sxu - sx * su) / (n * sxx - sx * sx), a = (su - b * sx) / n;
  const d = (n * szv - sz * sv) / (n * szz - sz * sz), c = (sv - d * sz) / n;
  return { a, b, c, d, px: (x) => a + b * x, py: (z) => c + d * z, wx: (u) => (u - a) / b, wz: (v) => (v - c) / d };
})();

// 输出尺寸：默认与棋盘同比例，1024 宽。--aspect 2 给宽屏画布，--content 0.86 让陆地只占画布高度的 86%，
// 剩下的是海（宽屏裁切只会裁到海，不会裁到城池）。--notowns 不画城点，--noroads 不画道路，供 ComfyUI 重绘纯地形。
const AW = Number(arg('--w', 1024));
const ASPECT = Number(arg('--aspect', flat.size[0] / flat.size[1]));
const CONTENT = Number(arg('--content', 1));
const W = AW, H = Math.round(AW / ASPECT);
const OUT = arg('--out', 'E:/tmp/map_struct.png');
// 棋盘 px → 本图 px：陆地按 content 高度等比缩放后居中，四周余下的都是海
const S = Math.min(H * CONTENT / flat.size[1], W * CONTENT / flat.size[0]);
const OXX = (W - flat.size[0] * S) / 2, OYY = (H - flat.size[1] * S) / 2;
const K = S;
const px = (u) => OXX + u * S, py = (v) => OYY + v * S;

const rgb = new Uint8Array(W * H * 3);
const set = (i, r, g, b) => { rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b; };
const get = (i) => [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]];

// 底色：海 = 中灰蓝，陆 = 米黄（只给 ComfyUI 认位置，不做美术）
const SEA = [118, 148, 158], LAND = [232, 226, 205];
const hbuf = readFileSync(join(SAND, 'height.bin'));
const height = new Uint16Array(hbuf.buffer.slice(hbuf.byteOffset, hbuf.byteOffset + hbuf.byteLength));
const [X0, , Z0] = meta.box, [GW, GH] = meta.grid, [DX, DZ] = meta.step, [H0, H1] = meta.h;
const SEA_Y = 0.14;
const hAt = (x, z) => {
  const fk = (x - X0) / DX, fj = (z - Z0) / DZ, k = Math.floor(fk), j = Math.floor(fj), a = fk - k, b = fj - j;
  const at = (kk, jj) => H0 + height[Math.min(GH - 1, Math.max(0, jj)) * GW + Math.min(GW - 1, Math.max(0, kk))] / 65535 * (H1 - H0);
  return (at(k, j) * (1 - a) + at(k + 1, j) * a) * (1 - b) + (at(k, j + 1) * (1 - a) + at(k + 1, j + 1) * a) * b;
};

// 1) 陆海：海岸线用中国疆域多边形（比高度场干净），陆地再按高度压一点色
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const u = (x - OXX) / S, v = (y - OYY) / S;
  const wx = FIT.wx(u), wz = FIT.wz(v);
  const lon = lonOf(wx), lat = latOf(wz);
  const i = y * W + x;
  const inBox = wx >= meta.box[0] && wx <= meta.box[1] && wz >= meta.box[2] && wz <= meta.box[3];
  // 棋盘世界之外照高度场接着长（宽屏画布多出来的两侧是陆地的延续，不是海），海岸只在棋盘范围内由疆域多边形决定
  const h = hAt(wx, wz);
  if (inBox && !isLand(lon, lat) && h <= SEA_Y + 0.004) { set(i, SEA[0], SEA[1], SEA[2]); continue; }
  if (h > 2.15) { // 高原雪线：给模型一个「这一片是雪山」的提示
    const s = Math.max(0, Math.min(1, (h - 2.15) / 0.9));
    set(i, 235 - 10 * s, 238 - 10 * s, 240 - 8 * s);
    continue;
  }
  const t = Math.max(0, Math.min(1, h / 2.2));
  set(i, LAND[0] - 18 * t, LAND[1] - 12 * t, LAND[2] - 30 * t);
}

// 2) 河流、湖泊：青灰细线 / 蓝块
const line = (pts, halfPx, col, al) => {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1)));
    for (let q = 0; q <= n; q++) {
      const t = q / n, cx = x1 + (x2 - x1) * t, cy = y1 + (y2 - y1) * t;
      for (let dy = -Math.ceil(halfPx); dy <= Math.ceil(halfPx); dy++) for (let dx = -Math.ceil(halfPx); dx <= Math.ceil(halfPx); dx++) {
        const d = Math.hypot(dx, dy); if (d > halfPx) continue;
        const xx = Math.round(cx + dx), yy = Math.round(cy + dy);
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const k = al * (d > halfPx - 1 ? 0.6 : 1), i = yy * W + xx, o = get(i);
        set(i, o[0] * (1 - k) + col[0] * k, o[1] * (1 - k) + col[1] * k, o[2] * (1 - k) + col[2] * k);
      }
    }
  }
};
const WATER = [78, 118, 132];
for (const rv of RIVERS) line(rv.pts.map(([lon, lat]) => [px(FIT.px(toX(lon))), py(FIT.py(toZ(lat)))]), Math.max(1.2, rv.w * 0.9 * K * 118 / 118), WATER, 0.95);
for (const lk of LAKES) {
  const cx = px(FIT.px(toX(lk.lon))), cy = py(FIT.py(toZ(lk.lat)));
  const rx = Math.max(2, Math.abs(FIT.b) * 0.9 * lk.rx * K), ry = Math.max(2, Math.abs(FIT.d) * lk.ry * K);
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const d = Math.hypot((x - cx) / rx, (y - cy) / ry); if (d > 1) continue;
    set(y * W + x, WATER[0], WATER[1], WATER[2]);
  }
}

// 3) 山脉：沿脊线盖一组灰色小三角，告诉模型「这一条是山」
const MOUNT = [150, 143, 126], MOUNT_D = [104, 98, 84];
const tri = (cx, cy, w, h, col) => {
  for (let y = 0; y < h; y++) {
    const half = w / 2 * (y / h);
    for (let x = -half; x <= half; x++) {
      const xx = Math.round(cx + x), yy = Math.round(cy - h + y);
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      set(yy * W + xx, col[0], col[1], col[2]);
    }
  }
};
for (const R of RANGES) {
  const pts = R.pts.map(([lon, lat]) => [px(FIT.px(toX(lon))), py(FIT.py(toZ(lat)))]);
  const big = R.h >= 0.85;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const len = Math.hypot(x2 - x1, y2 - y1), step = Math.max(7, (big ? 26 : 18));
    const n = Math.max(1, Math.round(len / step));
    for (let q = 0; q < n; q++) {
      const t = (q + 0.5) / n, cx = x1 + (x2 - x1) * t, cy = y1 + (y2 - y1) * t;
      const w = (big ? 26 : 17) * (0.8 + 0.4 * ((i + q) % 3) / 2), h = w * (big ? 0.75 : 0.55);
      tri(cx, cy, w, h, MOUNT);
      tri(cx + w * 0.16, cy + h * 0.18, w * 0.62, h * 0.66, MOUNT_D);
    }
  }
}

// 4) 道路（棋盘里就是像素折线，直接用；--noroads 时不画，供 ComfyUI 重绘干净的底图）
if (args.includes('--noroads') === false && arg('--noroads', '0') !== '1') {
  for (const r of flat.roads) {
    const p = r.p; if (!p || p.length < 4) continue;
    const pts = [];
    for (let i = 0; i < p.length - 1; i += 2) pts.push([px(p[i]), py(p[i + 1])]);
    line(pts, 1.1, [138, 110, 78], 0.9);
  }
}

// 5) 城邑：暗红点 + 白圈，位置就是玩家的 cx,cy（--notowns 不画）
if (!args.includes('--notowns')) for (const c of flat.cities) {
  const cx = px(c.cx), cy = py(c.cy), rad = Math.max(4, Math.min(9, c.rx * K * 0.5));
  for (let y = Math.floor(cy - rad - 2); y <= cy + rad + 2; y++) for (let x = Math.floor(cx - rad - 2); x <= cx + rad + 2; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const d = Math.hypot(x - cx, y - cy);
    if (d > rad + 2) continue;
    const i = y * W + x;
    if (d > rad) set(i, 250, 248, 240);
    else set(i, 152, 56, 44);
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
const rgba = new Uint8Array(W * H * 4);
for (let i = 0; i < W * H; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = 255; }
const stride = 1 + W * 4, raw = Buffer.alloc(H * stride);
for (let y = 0; y < H; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * W * 4, W * 4).copy(raw, y * stride + 1);
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]));
console.log(`struct ${W}x${H} -> ${OUT}  fit a=${FIT.a.toFixed(1)} b=${FIT.b.toFixed(2)} c=${FIT.c.toFixed(1)} d=${FIT.d.toFixed(2)}`);
// 棋盘 px → 本图 px 的变换，合成城池与改写 board.json 时照这个算，两边才对得齐
writeFileSync(OUT.replace(/\.png$/i, '') + '.json', JSON.stringify({ w: W, h: H, s: S, ox: OXX, oy: OYY }));
