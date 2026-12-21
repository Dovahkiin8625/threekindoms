// Prompts for the built-in pictures a custom piece of equipment may wear.
// 2026-12-21: the shelf is the 热血传奇 wardrobe the player knows — 祖玛 → 赤月 (圣战/法神/天尊) → 魔龙 (开天/玄天/镇天,
// 雷霆/凤天) → 火龙 → 王者, weapons and clothes only, clothes are the male versions. Each icon is painted FROM the real
// in-game weapon/clothes picture: ComfyUI's image_qwen_image_2_1_image_edit (E:/tmp/qwen_edit.mjs) with the reference at
// E:/tmp/mir_ref/prep/mir_<art>.png, then cut to assets/ai/icon/equip/lib/<w01..w13|a01..a12>.webp by tools/slice_equip_lib.py.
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
  // 魔龙 (开天／玄天／镇天)
  { art: 'w07', name: '开天', look: 'a colossal slab of a great sword cut from one piece of dark iron, a pale rune script running down a raised channel in the blade, a black dragon-head guard with gold horns and a red gem, a square iron pommel' },
  { art: 'w08', name: '玄天', look: 'a slim straight double-edged jian, a long pale blue-white watered steel blade, a dark blue guard with silver wing-like flares and a turquoise jewel in its centre, a dark wire-wrapped grip and a ring pommel' },
  { art: 'w09', name: '镇天', look: 'a long single-edged curved sabre, a bright silver blade with barbed teeth standing up along its spine, a red-orange lacquered guard painted with gold magic sigils, a segmented gold-wrapped grip' },
  // 火龙
  { art: 'w10', name: '火龙之刃', look: 'a long straight blade of dark crimson steel with a molten red-hot vein running up its fuller, an ornate silver dragon-shaped guard and a dark wrapped grip' },
  // 王者 (王者剑／王者之刃／王者之杖)
  { art: 'w11', name: '王者剑', look: 'a straight royal greatsword, a gold-cased blade inlaid with pale blue stone veins, a crown-like gold guard set with a blue oval gem, a fine curb chain hanging from the pommel' },
  { art: 'w12', name: '王者之刃', look: 'an enormous cleaver-like blade, dark red lacquered steel banded in gold filigree, a hooked notch cut into the back of the tip, a gold dragon-head guard with swept wings' },
  { art: 'w13', name: '王者之杖', look: 'a tall mage staff whose head is a golden rose in full bloom with a glowing red jewel at its heart, a slender dark shaft ending in a small gold spike' },
  // 主宰／传奇／热血 (荣耀之后的高阶三档)
  { art: 'w14', name: '主宰神剑', look: 'a slim knightly longsword, a pale blue-white polished blade with a faint crystal sheen, a heavy gold guard shaped like a winged dragon claw with a violet gem, a short gold pommel' },
  { art: 'w15', name: '传奇战刃', look: 'a monstrous single-edged cleaver blade sweeping in a wide curve, a golden mirror-polished steel face engraved with a serpentine dragon, a golden dragon-jaw guard and a short gold-wrapped grip' },
  { art: 'w16', name: '热血战刃', look: 'the same monstrous curved cleaver blade as the previous one, but its steel burning blood-red with molten gold veins, a dragon-jaw guard of ivory and gold, flame licking off its edge' },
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
  // 魔龙 (雷霆战甲 / 凤天魔甲)
  { art: 'a07', name: '雷霆战甲', look: 'a warrior plate armour of dark navy lacquered steel over a long blue robe with silver filigree, broad silver pauldrons, a gold beast-head buckle at the waist and a pair of blazing gold light-wings standing behind the shoulders' },
  { art: 'a08', name: '凤天魔甲', look: 'a heavy purple-and-silver plate armour covered in spikes, twin dragon-head pauldrons, a horned beast-face breastplate, layered scale skirt plates and a violet cape' },
  // 火龙
  { art: 'a09', name: '火龙战甲', look: 'a gold-and-black armour wreathed in orange flame, a horned golden helm, a flame-patterned breastplate with a glowing core, a long dark robe beneath and huge wings of living fire behind the shoulders' },
  // 王者 (王者战甲 / 王者魔甲 / 王者道袍)
  { art: 'a10', name: '王者战甲', look: 'a full royal gold plate armour with twin dragon-head pauldrons carrying tall gold spikes, a snarling gold mask helmet, red dragon motifs on the skirt plates and a long gold cape' },
  { art: 'a11', name: '王者魔甲', look: 'a mage armour of dark crimson and black, bat-wing spiked pauldrons, a violet-glowing ornament at the chest, gold trim on every edge and a layered skirt of red-and-black plates' },
  { art: 'a12', name: '王者道袍', look: 'a royal blue taoist robe with a tall silver-white winged collar, wide white cape panels over the shoulders, a blue gem clasp at the chest and gold hem bands over a white inner robe' },
  // 主宰／传奇／热血 (荣耀之后的高阶三档)
  { art: 'a13', name: '主宰神甲', look: 'a warrior plate armour of crimson and gold with a horned violet-crowned helm, a huge gold beast-head chest plate, white spectral light-wings sweeping out behind the shoulders, layered crimson skirt plates with gold sigils and long white under-robes' },
  { art: 'a14', name: '传奇战甲', look: 'a full gold plate armour with a flame-crowned helm, a snarling gold demon mask breastplate, broad spiked gold pauldrons, a glowing core at the waist and huge wings of burning gold light behind the shoulders' },
  { art: 'a15', name: '热血战甲', look: 'a pale silver-and-gold plate armour with a tall horned helm, a red-jewelled breastplate, sharp blade-like pauldrons, a crimson tabard over white robes and enormous iridescent rainbow-phoenix wings behind the shoulders' },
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
const OUTDIR = process.env.EQUIP_OUT || 'E:/tmp/equip_lib5';
const PREFIX = process.env.EQUIP_PREFIX || 'equip_lib5';
if (process.argv[1] && process.argv[1].endsWith('equip_lib_prompts.mjs')) {
  const argv = process.argv.slice(2);
  const onlyAt = argv.indexOf('--only');
  const only = onlyAt >= 0 ? new Set(argv[onlyAt + 1].split(',')) : null;
  if (onlyAt >= 0) argv.splice(onlyAt, 2);
  const [a, b] = argv;
  if (a === '--forms') (b === 'armor' ? ARMORS : WEAPONS).forEach((f, i) => console.log(art(b ?? 'weapons', i), f.name, f.look));
  else if (a === '--jobs') {
    const { writeFileSync } = await import('node:fs');
    const out = [];
    for (const [kind, list] of [['weapons', WEAPONS], ['armor', ARMORS]]) {
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (only && !only.has(it.art)) continue;
        out.push({
          name: it.art, prefix: `${PREFIX}/${it.art}`, out: `${OUTDIR}/${it.art}.png`,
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
