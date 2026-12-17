// Re-bake the flat strategy map's ownership grid (board.json → tint.territoryPicture) from the picture it is drawn over.
//
// tint.territory comes from the 3D board's tintAt (bake_strategy_flat.mjs): its land is the sand table's ground, not this
// picture's coast. Once the flat map was re-drawn on an AI terrain picture the two stopped agreeing, so the owners' wash
// spilled far out over the sea (the flat colour blob east of 建业) while land the table did not know stayed bare. The 3D
// board still wants its own grid, so the picture's goes beside it; src/strategyflat.js reads territoryPicture first.
// Here each cell is land or sea by its own colours — the picture's water is (0, ~110, ~155) and land always has red —
// and a land cell belongs to the town nearest it, the rule the old grid used too.
//
//   node hd2d-mvp/tools/bake_flat_land.mjs --map E:/tmp/wm_ai/cn_b.png --board hd2d-mvp/assets/ai/sandtable/cg2d/board.json
//   ... --preview E:/tmp/wm_ai/land_mask.png     white land on black sea, to eyeball the coast
//
// board.json is rewritten in place (a .bak is left beside it); the grid's size follows tint.territory and it is rle8.
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import zlib from 'node:zlib';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const mapPath = arg('--map'), boardPath = arg('--board'), preview = arg('--preview');
const ffmpeg = arg('--ffmpeg', process.env.FFMPEG || 'ffmpeg');
if (!mapPath || !boardPath) { console.error('usage: bake_flat_land.mjs --map <picture.png> --board <board.json> [--preview <out.png>] [--ffmpeg <exe>]'); process.exit(2); }

// The picture is decoded to raw RGB by ffmpeg; its size is read from the PNG's own IHDR (no ffprobe to parse).
const head = readFileSync(mapPath).subarray(0, 33);
const W = head.readUInt32BE(16), H = head.readUInt32BE(20);
const raw = execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', mapPath, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: W * H * 3 + (1 << 20) });
if (raw.length !== W * H * 3) throw new Error(`decoded ${raw.length} bytes, wanted ${W * H * 3}`);

const board = JSON.parse(readFileSync(boardPath, 'utf8'));
const T = board.tint, TW = T.territory?.w, TH = T.territory?.h;
if (!TW || !TH) throw new Error('board.json has no tint.territory grid to size the picture grid by');
const cities = board.cities;

// Water: almost no red, and the blue plainly above the green. Snow and haze stay land (they carry red), rivers count as
// water — a sliver of no wash along one is invisible at the map's size, and the filter below closes the thin ones.
const isWater = (x, y) => { const q = (y * W + x) * 3; return raw[q] < 40 && raw[q + 2] > 105 && raw[q + 2] > raw[q + 1] + 18; };

// A cell's verdict is its water share, then two 3x3 majority passes: they close rivers and pinholes and even the coast.
const gx = W / TW, gy = H / TH, water = new Float32Array(TW * TH), S = 4;
for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
  let n = 0, wet = 0;
  for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
    const x = Math.min(W - 1, Math.floor((i + (sx + .5) / S) * gx)), y = Math.min(H - 1, Math.floor((j + (sy + .5) / S) * gy));
    n++; if (isWater(x, y)) wet++;
  }
  water[j * TW + i] = wet / n;
}
let land = Uint8Array.from(water, (w) => (w > 0.5 ? 0 : 1));
for (let pass = 0; pass < 2; pass++) {
  const next = land.slice();
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
    let l = 0, n = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const jj = j + dj, ii = i + di; if (jj < 0 || jj >= TH || ii < 0 || ii >= TW) continue;
      n++; l += land[jj * TW + ii];
    }
    next[j * TW + i] = l * 2 > n ? 1 : 0;
  }
  land = next;
}

// Each land cell goes to the town whose centre is nearest on the picture; sea and the frame's outside are -1.
const cells = new Int16Array(TW * TH).fill(-1);
for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
  if (!land[j * TW + i]) continue;
  const x = (i + .5) * gx, y = (j + .5) * gy;
  let best = -1, bd = Infinity;
  for (const c of cities) { const d = (c.cx - x) ** 2 + (c.cy - y) ** 2; if (d < bd) { bd = d; best = c.id; } }
  cells[j * TW + i] = best;
}

// rle8 as the game reads it: a pair of chars, city id + 1 then the run's length (255 at most).
const runs = [];
for (let i = 0; i < cells.length;) { let n = 1; while (n < 255 && i + n < cells.length && cells[i + n] === cells[i]) n++; runs.push(cells[i] + 1, n); i += n; }
let packed = ''; for (let i = 0; i < runs.length; i += 8192) packed += String.fromCharCode(...runs.slice(i, i + 8192));
copyFileSync(boardPath, `${boardPath}.bak`);
T.territoryPicture = { w: TW, h: TH, encoding: 'rle8', city: Buffer.from(packed, 'latin1').toString('base64') };
writeFileSync(boardPath, JSON.stringify(board));

let landCells = 0; for (const v of cells) if (v >= 0) landCells++;
console.log(`${TW}×${TH} grid from ${W}×${H}: land ${(landCells / cells.length * 100).toFixed(1)}% of cells, ${runs.length / 2} runs, board.json rewritten (backup .bak)`);

if (preview) {
  const S2 = 3, PW = TW * S2, PH = TH * S2, px = Buffer.alloc(PW * PH * 3);
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    const v = cells[Math.floor(y / S2) * TW + Math.floor(x / S2)];
    const q = (y * PW + x) * 3, c = v >= 0 ? [236, 236, 236] : [14, 14, 18];
    px[q] = c[0]; px[q + 1] = c[1]; px[q + 2] = c[2];
  }
  writeFileSync(preview, png(PW, PH, px));
  console.log(`preview ${preview}`);
}

// A minimal PNG writer (RGB, no filtering) — the tools here have no image library between them.
function png(w, h, rgb) {
  const crcTable = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c; }
  const crc = (buf) => { let c = 0xffffffff; for (const v of buf) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, sum]);
  };
  const stride = w * 3 + 1, body = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) rgb.copy(body, y * stride + 1, y * w * 3, (y + 1) * w * 3);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(body)), chunk('IEND', Buffer.alloc(0))]);
}
