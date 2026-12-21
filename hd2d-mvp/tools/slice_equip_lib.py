#!/usr/bin/env python3
"""Cut the built-in pictures of custom equipment (tools/equip_lib_prompts.mjs, painted by ComfyUI from the 热血传奇
reference shots) into assets/ai/icon/equip/lib/{w01..w16,a01..a15}.webp — 128×128, transparent, in the same hand as
the 32 original icons (slice_equip_icons.py): backdrop keyed off the colour the painter actually left, the largest piece
kept, the long-hafted staffs cropped to the head so the head reads at shop size.
  python3 hd2d-mvp/tools/slice_equip_lib.py [--src DIR] [art ...]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
import slice_equip_icons as base  # key() / blobs() / head(): the same keying as the original 32 icons

MVP = Path(__file__).resolve().parent.parent
OUT = MVP / 'assets/ai/icon/equip/lib'
SIZE, PAD = 128, 8
# 长柄的几件：整件照 45° 斜着放，缩到 128 就只剩一根线，按原版的做法留头部与上半截（tip 朝右上）。
# 祖玛的裁决之杖 是粗铁棒、开天／镇天／玄天／龙纹剑 是宽刃，整件都看得清；骨玉权杖、噬魂法杖 与王者的玫瑰杖 是长杆，只留头。
HEAD = {'w02', 'w05', 'w13'}
# 王者的玫瑰杖 head 朝左上，斜切那套（留右上）会把花朵切掉，所以它按高度留上段。
TOPCROP = {'w13': 0.42}
COUNTS = (('w', 16), ('a', 15))


def piece(path):
    """The painted piece as RGBA: alpha from how far each pixel is from the backdrop the painter actually left (sampled
    from the four corners, so a lighter pink or a slightly off-magenta still keys), a 2 px rim eaten off so the halo along
    the outline goes too, and the magenta cast pulled out of what is left."""
    im = Image.open(path).convert('RGB')
    a = np.asarray(im).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    corners = np.concatenate([a[:8, :8].reshape(-1, 3), a[:8, -8:].reshape(-1, 3),
                              a[-8:, :8].reshape(-1, 3), a[-8:, -8:].reshape(-1, 3)])
    bg = np.median(corners, axis=0)
    dist = np.sqrt(((a - bg) ** 2).sum(-1))
    alpha = np.clip((dist - 74.0) / 74.0, 0, 1)
    # despill: a magenta pixel is one whose red and blue run above its green — pull both back to the green, weighted by
    # how close the pixel still is to the backdrop, so a gem buried inside the piece keeps its colour
    near = np.clip((190.0 - dist) / 190.0, 0, 1)
    excess = np.clip(np.minimum(r, b) - g - 6.0, 0, None)
    # the painter also bleeds a soft magenta glow just outside the outline; it is far from the piece but still reads as
    # magenta, so cut its opacity down where it sits close to the backdrop
    mag = np.clip(excess / 70.0, 0, 1)
    alpha = alpha * (1.0 - 0.9 * mag * near)
    excess = excess * near
    r = np.clip(r - excess * 1.1, 0, 255)
    b = np.clip(b - excess * 1.1, 0, 255)
    rgba = np.dstack([r, g, b, alpha * 255]).clip(0, 255).astype(np.uint8)
    # eat the outer 3 px: the halo lives exactly on the outline
    al = Image.fromarray(rgba[..., 3]).filter(ImageFilter.MinFilter(7))
    rgba[..., 3] = np.minimum(rgba[..., 3], np.asarray(al))
    mask = rgba[..., 3] > 40
    lab, n = base.blobs(mask)
    if not n:
        sys.exit(f'{path.name}: nothing but backdrop')
    big = np.argmax(np.bincount(lab[lab > 0]))
    sel = lab == big
    ys, xs = np.nonzero(sel)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    p = rgba[y0:y1, x0:x1].copy()
    p[~sel[y0:y1, x0:x1], 3] = 0
    return p


def icon(p, size=SIZE, pad=PAD):
    h, w = p.shape[:2]
    k = (size - 2 * pad) / max(h, w)
    nw, nh = max(1, round(w * k)), max(1, round(h * k))
    q = p.astype(np.float32)
    q[..., :3] *= q[..., 3:] / 255                      # premultiplied, so no magenta fringe
    chans = [np.asarray(Image.fromarray(q[..., i]).resize((nw, nh), Image.LANCZOS)) for i in range(4)]
    q = np.dstack(chans)
    a = q[..., 3:4]
    rgb = np.where(a > 0.5, q[..., :3] / np.maximum(a, 1) * 255, 0)
    q = np.dstack([rgb, a]).clip(0, 255).astype(np.uint8)
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    canvas.paste(Image.fromarray(q, 'RGBA'), ((size - nw) // 2, (size - nh) // 2))
    return canvas


def main():
    args = sys.argv[1:]
    src = Path('E:/tmp/equip_lib')
    if '--src' in args:
        i = args.index('--src')
        src = Path(args[i + 1])
        del args[i:i + 2]
    arts = args or [f'{p}{n:02d}' for p, c in COUNTS for n in range(1, c + 1)]
    OUT.mkdir(parents=True, exist_ok=True)
    done = 0
    for art in arts:
        f = src / f'{art}.png'
        if not f.exists():
            print(f'skip (missing): {f.name}')
            continue
        p = piece(f)
        if art in TOPCROP:
            p = p[:max(1, int(p.shape[0] * TOPCROP[art]))]
        elif art in HEAD:
            p = base.head(p)
        icon(p).save(OUT / f'{art}.webp', 'WEBP', lossless=True, quality=100, method=6)
        done += 1
    print(f'wrote {done} icons to {OUT}')
    # 拼一张联络表（本地看，不进仓库）
    sheet = Image.new('RGBA', (6 * 136, 6 * 136), (10, 12, 14, 255))
    for i, art in enumerate([f'{p}{n:02d}' for p, c in COUNTS for n in range(1, c + 1)]):
        f = OUT / f'{art}.webp'
        if not f.exists():
            continue
        sheet.alpha_composite(Image.open(f), (i % 6 * 136 + 4, i // 6 * 136 + 4))
    (src / 'contact.png').parent.mkdir(parents=True, exist_ok=True)
    sheet.save(src / 'contact.png')
    print(f'contact sheet: {src / "contact.png"}')


if __name__ == '__main__':
    main()
