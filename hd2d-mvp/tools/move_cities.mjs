// 微调两座城的位置：新野靠近荆州，衡阳移到荆州西南
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const P = 'assets/ai/sandtable/cg2d/board.json';
const b = JSON.parse(readFileSync(P, 'utf8'));
const MOVE = { 13: [1825, 832], 22: [1665, 1035], 27: [1510, 1010], 18: [2088, 1352], 9: [1070, 368] }; // 13 新野, 22 衡阳（涪陵与荆州之间）, 27 涪陵, 18 交州, 9 西平关
for (const [id, [x, y]] of Object.entries(MOVE)) {
  const c = b.cities[+id], dx = x - c.cx, dy = y - c.cy;
  c.cx = +x.toFixed(1); c.cy = +y.toFixed(1);
  if (c.flag) c.flag = [+(c.flag[0] + dx).toFixed(1), +(c.flag[1] + dy).toFixed(1)];
  if (c.tag) c.tag = [+(c.tag[0] + dx).toFixed(1), +(c.tag[1] + dy).toFixed(1)];
  console.log(`city ${id} -> ${x},${y} (moved ${dx.toFixed(0)},${dy.toFixed(0)})`);
}
// 看看新位置是不是落在水里
const [W, H] = b.size, S = 3, gw = Math.ceil(W / S), gh = Math.ceil(H / S);
const FF = 'D:/Program Files/ffmpeg-master-latest-win64-gpl-shared/bin/ffmpeg.exe';
const r = spawnSync(FF, ['-v', 'error', '-i', 'E:/tmp/wm_ai/cn_b.png', '-vf', `scale=${gw}:${gh}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
const px = Buffer.from(r.stdout);
const wet = (x, y) => {
  const i = (Math.round(y / S) * gw + Math.round(x / S)) * 3;
  const R = px[i], G = px[i + 1], B = px[i + 2];
  return B > R + 22 && B > 62 && B >= G - 6;
};
for (const [id, [x, y]] of Object.entries(MOVE)) console.log(`city ${id} at ${x},${y} water=${wet(x, y)}`);
writeFileSync(P, JSON.stringify(b));

