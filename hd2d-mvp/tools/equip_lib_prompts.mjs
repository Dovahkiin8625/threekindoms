// Prompts for the built-in pictures a custom piece of equipment may wear.
// 2026-12-21: the shelf is the 热血传奇 wardrobe the player knows — 祖玛 → 圣战/法神/天尊 (魔龙那三件 雷霆/烈焰/光芒 暂时不做),
// weapons and clothes only, three of each tier per class (戰/法/道). Each icon is painted FROM the real in-game
// weapon/clothes picture: ComfyUI's image_qwen_image_2_1_image_edit (E:/tmp/qwen_edit.mjs) with the reference at
// E:/tmp/mir_ref/prep/mir_<art>.png, then cut to assets/ai/icon/equip/lib/<w|a><01..06>.webp by tools/slice_equip_lib.py.
// (游戏安装目录 E:/热血传奇 的 Items.wzl／stateitem.wzl 里，内观图只是 32×23 的 8 位索引位图、调色板在客户端里，
//  像素量撑不起 CG 重绘，所以原图取同款装备的官方高清图。)
// The names the picker prints are ui.equip.lib_* (locales/*/ui.json).
//   node hd2d-mvp/tools/equip_lib_prompts.mjs weapons|armor [n]   → prints the prompt
//   node hd2d-mvp/tools/equip_lib_prompts.mjs --forms [weapons|armor]
//   node hd2d-mvp/tools/equip_lib_prompts.mjs --jobs <file.json>  → the job list for E:/tmp/qwen_edit.mjs
export const WEAPONS = [
  // 祖玛 (祖玛教主的三神兵)
  { art: 'w01', name: '裁决之杖', look: 'a heavy war rod of black iron, a thick blunt head with four angular flanges, a gold-wrapped butt and a leather grip' },
  { art: 'w02', name: '骨玉权杖', look: 'a tall staff of pale jointed bone segments bound with jade rings, its head a knot of carved bone claws around a glowing jade orb' },
  { art: 'w03', name: '龙纹剑', look: 'a CURVED single-edged sabre with a golden dragon-shaped guard and a dark blade etched with dragon scales, not a straight sword' },
  // 圣战／法神／天尊 (赤月)
  { art: 'w04', name: '屠龙', look: 'an enormous single-edged broadsword, a black steel blade with hooked teeth along its spine, a golden dragon-head guard and a long two-hand grip' },
  { art: 'w05', name: '噬魂法杖', look: 'a staff whose shaft is two strands twisted together like a braid, its head a spiked claw holding a dark orb wreathed in violet light' },
  { art: 'w06', name: '逍遥扇', look: 'a large fully-opened folding fan, a gold-and-jade fan leaf with a round medallion at its centre, spiked ribs along the top and a beaded handle' },
];
export const ARMORS = [
  // 祖玛 (战神盔甲 / 恶魔长袍 / 幽灵战衣)
  { art: 'a01', name: '战神盔甲', look: 'a warrior plate armour of deep green lacquered steel with red-gold shoulder flares, a red chest emblem and a dark red cape at the back' },
  { art: 'a02', name: '恶魔长袍', look: 'a mage outfit: a tall conical hat over a tattered brown-and-violet robe, a red sash at the waist and blue trousers beneath' },
  { art: 'a03', name: '幽灵战衣', look: 'a taoist long coat of warm white cloth, two gold chest plates with a red jewel, a crimson sash and a gold-trimmed split hem' },
  // 圣战／法神／天尊 (赤月)
  { art: 'a04', name: '圣战宝甲', look: 'a silver plate armour with jade-green engravings, a snarling beast-face breastplate with red eyes, horn-like shoulder spikes and small wing fins at the back' },
  { art: 'a05', name: '法神披风', look: 'a mage robe of crimson and gold with white cape panels and a horned headpiece' },
  { art: 'a06', name: '天尊道袍', look: 'a long taoist robe in white, teal and violet with a wide cape hanging from the shoulders and gold-trimmed hem' },
];
const STYLE = `Look: a premium cinematic CG item render, the kind a modern AAA fantasy game puts on its equipment
codex page — photoreal materials rendered in 3D, not a flat painting.
Materials: physically-based surfaces with real micro-detail — blackened and brushed steel with a fine machining grain,
tempered blue-gold heat tint at the edges, tarnished gold filigree with tiny dents, cracked lacquer, hand-stitched
leather wrap, worn silk with a visible weave and frayed threads, gemstones with internal refraction and bright cores,
chipped and scratched edges, faint rust in the recesses, dust in the crevices.
Lighting: one strong warm key light from the upper left with crisp specular highlights and a razor-sharp edge
highlight along the silhouette, plus a cool cyan-violet rim light from behind; deep contrast, deep shadows, high dynamic
range, extremely sharp focus, no depth-of-field blur.
Magic: the item is alive with magic — emissive glow breathing out of its engraved runes, jewel sockets and blade
grooves; a thin curl of spark particles and embers drifting along the surface; a soft aura halo hugging the object's
own outline. The effects are tight to the piece and must not wash out its shape or its material detail.
Composition: ONE single piece, drawn alone, large, about 80% of the image, its whole shape visible and uncropped:
weapons laid diagonally at about 45 degrees with the tip toward the upper right; armour and clothes shown upright,
facing the viewer.
Backdrop: a perfectly flat pure magenta (#FF00FF) with no gradient, no texture, no fog, no shadow on it, and the glow
must not tint it — the piece itself must not be magenta or pink. Do NOT draw a frame, border, text, Chinese characters,
numbers, watermark or signature. No hands, no human figure, no mannequin, no scenery, no ground.`;
export function prompt(kind, n) {
  const isArmor = kind === 'armor' || kind === 'armors';
  const it = (isArmor ? ARMORS : WEAPONS)[n];
  const head = isArmor
    ? `A product shot of an EMPTY suit of clothes — a hollow garment standing on its own, the collar open onto darkness.
There is NO person inside: no head, no face, no skin, no hands, no legs, and nothing held in any hand.
`
    : '';
  const empty = isArmor
    ? `\nKeep it hollow: the reference may show someone wearing it holding a weapon — take the garment only, throw the
body and the weapon away, and leave the garment standing open by itself.`
    : '';
  return `${head}Use the reference picture as the design. Rebuild THAT object — ${it.look} — as a detailed CG item render,
keeping its silhouette, proportions, materials and colours faithful to the reference.${empty}
Remove everything that belongs to the screenshot: interface frames, buttons, stat text, item grid, watermark, scenery
and any other objects around it.
The reference may be small, blurry or low-poly — give it full CG detail, crisp bevels, sharp material definition and
magical glow that the reference could not show, but do NOT redesign the shape and do not add new parts that are not in
the reference.
${STYLE}`;
}
export const art = (kind, n) => (kind === 'armor' || kind === 'armors' ? ARMORS : WEAPONS)[n].art;
if (process.argv[1] && process.argv[1].endsWith('equip_lib_prompts.mjs')) {
  const [a, b] = process.argv.slice(2);
  if (a === '--forms') (b === 'armor' ? ARMORS : WEAPONS).forEach((f, i) => console.log(art(b ?? 'weapons', i), f.name, f.look));
  else if (a === '--jobs') {
    const { writeFileSync } = await import('node:fs');
    const out = [];
    for (const [kind, list] of [['weapons', WEAPONS], ['armor', ARMORS]]) {
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        out.push({
          name: it.art, prefix: `equip_lib4/${it.art}`, out: `E:/tmp/equip_lib4/${it.art}.png`,
          images: [`E:/tmp/mir_ref/prep/mir_${it.art}.png`],
          prompt: prompt(kind, i),
          negative: 'text, letters, watermark, frame, border, UI, human, hand, face, person, scenery, ground, plain flat cel shading, cartoon, low detail, extra objects, magenta item, pink glow',
          resolution: 1536, seed: 8100 + i + (kind === 'armor' ? 40 : 0), steps: 32, cfg: 1,
        });
      }
    }
    writeFileSync(b, JSON.stringify(out, null, 1));
    console.log(`wrote ${out.length} jobs to ${b}`);
  } else console.log(prompt(a, Number(b ?? 0)));
}
