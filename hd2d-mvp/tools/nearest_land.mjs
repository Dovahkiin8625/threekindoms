// 在目标点附近找最近的陆地，避免把城摆进江里
import { spawnSync } from 'node:child_process';
const FF = 'D:/Program Files/ffmpeg-master-latest-win64-gpl-shared/bin/ffmpeg.exe';
const W = 3616, H = 1824, S = 3, gw = Math.ceil(W / S), gh = Math.ceil(H / S);
const r = spawnSync(FF, ['-v', 'error', '-i', 'E:/tmp/wm_ai/cn_b.png', '-vf', `scale=${gw}:${gh}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
const px = Buffer.from(r.stdout);
const wet = (x, y) => { const i = (Math.round(y / S) * gw + Math.round(x / S)) * 3; const R = px[i], G = px[i + 1], B = px[i + 2]; return B > R + 22 && B > 62 && B >= G - 6; };
const targets = JSON.parse(process.argv[2]);
for (const [name, [tx, ty]] of Object.entries(targets)) {
  let best = null;
  for (let dy = -160; dy <= 160; dy += 10) for (let dx = -160; dx <= 160; dx += 10) {
    const x = tx + dx, y = ty + dy;
    if (wet(x, y)) continue;
    // 周围 30px 也得是陆地
    let ok = true;
    for (const [ox, oy] of [[30, 0], [-30, 0], [0, 30], [0, -30], [22, 22], [-22, -22]]) if (wet(x + ox, y + oy)) ok = false;
    if (!ok) continue;
    const d = Math.hypot(dx, dy);
    if (!best || d < best.d) best = { x, y, d };
  }
  console.log(name, best ? `${best.x},${best.y} (off ${best.d.toFixed(0)})` : 'none');
}
