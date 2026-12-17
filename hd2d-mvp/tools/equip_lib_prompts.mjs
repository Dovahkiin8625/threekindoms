// Prompts for the 40 built-in pictures a custom piece of equipment may wear (tools/gen_equip_lib.sh →
// ComfyUI's image_qwen_image_2_1_t2i), cut to assets/ai/icon/equip/lib/<w|a><01..20>.webp by tools/slice_equip_lib.py.
// Same hand as tools/equip_icon_prompts.mjs (the 32 original icons), so a custom piece stands beside them in the shop.
//   node hd2d-mvp/tools/equip_lib_prompts.mjs weapons|armor [n]   → prints the prompt
//   node hd2d-mvp/tools/equip_lib_prompts.mjs --forms [weapons|armor]
//   node hd2d-mvp/tools/equip_lib_prompts.mjs --jobs <file.json>  → the job list for E:/tmp/qwen_t2i.mjs
export const WEAPONS = [
  'a short dagger with a leaf-shaped iron blade, a plain cross guard and a cord-wrapped grip',
  'a plain straight double-edged steel sword, a simple bronze guard and a leather-wrapped hilt',
  'a long single-edged sabre with a ring pommel and a narrow fuller running down the back of the blade',
  'a heavy broad chopping blade with a thick spine and a short iron guard, battle-worn edge',
  'two crossed short swords, slim blades, red cord bindings on the grips',
  'a slender thrusting sword with a narrow square-section blade and a small round guard',
  'a long-handled glaive with a broad crescent-moon blade, a dark lacquered shaft and an iron butt cap',
  'a long-handled sabre with a hooked spur on the back of the blade and a red tassel at the socket',
  'a long-handled weapon headed by three sharp points, the middle one longest, a dark shaft',
  'a short spear with a leaf-shaped steel head on a plain wooden shaft',
  'a long spear with a slim steel head, a red tassel below the socket and a dark shaft',
  'a halberd with a tall spear point flanked by two crescent side blades, lacquered shaft, red tassels',
  'a single-bladed battle axe with a broad crescent head on a long reinforced haft',
  'a double-headed war axe, two symmetrical crescent blades, an iron-banded haft',
  'a spiked mace whose head is a wolf-tooth club studded with blunt iron teeth, a wrapped grip',
  'a war hammer with a square iron head and a short claw on the back, an iron-banded haft',
  'an iron staff, a plain heavy metal rod with ridged ends and a leather-wrapped middle',
  'a pair of hooked swords, each blade curving into a hook at the tip with a crescent guard',
  'a meteor hammer: a spiked iron ball on a long chain, the chain coiled and the ball foremost',
  'a ceremonial straight sword with gold inlaid stars down the blade and a jade-studded pommel',
];
export const ARMORS = [
  'a cuirass of stiff brown boiled-leather plates laced together with dark cord',
  'a lamellar iron armour of small rectangular plates laced in rows, shoulder guards and a belt',
  'a scale armour of small overlapping iron scales, dark teal, with bronze rims at the collar',
  'a brigandine of riveted cloth-covered plates, rows of iron rivets, a wide belt',
  'a full steel plate armour with rounded pauldrons, a breastplate and articulated faulds',
  'a padded cloth armour of thick quilted layers, ochre fabric with leather straps',
  'a studded leather war vest, dark hide set with iron studs and buckled sides',
  'a bronze ceremonial cuirass with embossed beast masks at the chest and a red sash',
  'a simple iron helmet with a rounded crown, brow plate and a short neck guard, on a stand',
  'a heavy iron helmet with a face mask, a crest ridge and a cheek guards, on a stand',
  'a long scholar robe of pale grey silk with dark trim and a wide sash, EMPTY and laid out flat with the sleeves spread wide, like a costume on a table, hollow, nothing inside it',
  'a long white feather cloak of layered crane plumage with dark trim, EMPTY and hung open from a plain wooden peg, hollow, nothing inside it',
  'a fur-lined war coat of dark hide with a thick collar of grey fur and bone toggles, EMPTY and hung open on a plain wooden hanger, hollow, nothing inside it',
  'a chainmail hauberk of fine iron rings with a hood, EMPTY and hung open from a plain wooden peg, its sleeves hanging down, hollow, nothing inside it, no pole, no staff',
  'a bamboo and lacquered wood cuirass, rectangular panels stitched with red cord, EMPTY, front view, hollow, nothing inside it',
  'a pair of large shoulder guards of lacquered iron plates laced with red cord',
  'a war skirt of hanging lacquered iron plates, four tassets laced with red cord',
  'a pair of iron forearm bracers with riveted cuffs, laid side by side, front view, hollow, no hands in them',
  'an ornate general armour with gold-trimmed pauldrons, a lion-head belt clasp and a red silk cape, an EMPTY hollow suit standing open on a plain wooden armour stand, nothing inside it, no head',
  'a dark lacquered armour with silver studs, red silk cords and a high collar, an EMPTY hollow suit standing open on a plain wooden armour stand, nothing inside it, no head',
];
const STYLE = `Style: hand-painted game item icon in the same hand as a HD-2D three-kingdoms tactics game (in the manner of
Octopath Traveler / Triangle Strategy): soft painterly shading, a warm dark-brown contour line, warm late-morning light
from the upper left, muted natural palette with small bright accents, slightly weathered materials.
ONE single piece, drawn alone, large, about 80% of the image, its whole shape visible and uncropped: long weapons laid
diagonally at about 45 degrees with the tip toward the upper right; armour and helmets shown upright in three-quarter
front view.
Backdrop: a perfectly flat pure magenta (#FF00FF) with no gradient, no texture, no shadow on it; the piece must not use
magenta or pink. Do NOT draw a frame, border, text, Chinese characters, numbers, watermark or signature. No hands,
no figures, no mannequin.`;
export function prompt(kind, n) {
  const form = (kind === 'armor' || kind === 'armors' ? ARMORS : WEAPONS)[n];
  return `A single game item icon on a flat pure magenta (#FF00FF) background.\nItem: ${form}.\n${STYLE}`;
}
export const art = (kind, n) => `${(kind === 'armor' || kind === 'armors' ? 'a' : 'w')}${String(n + 1).padStart(2, '0')}`;
if (process.argv[1] && process.argv[1].endsWith('equip_lib_prompts.mjs')) {
  const [a, b] = process.argv.slice(2);
  if (a === '--forms') (b === 'armor' ? ARMORS : WEAPONS).forEach((f, i) => console.log(art(b ?? 'weapons', i), f));
  else if (a === '--jobs') {
    const { writeFileSync } = await import('node:fs');
    const out = [];
    for (const [kind, forms] of [['weapons', WEAPONS], ['armor', ARMORS]]) for (let i = 0; i < forms.length; i++) {
      out.push({ name: art(kind, i), prefix: `equip_lib/${art(kind, i)}`, out: `E:/tmp/equip_lib/${art(kind, i)}.png`,
        prompt: prompt(kind, i), negative: 'text, letters, watermark, frame, border, human, hand, person, grid',
        width: 1024, height: 1024, seed: 7000 + i + (kind === 'armor' ? 40 : 0), steps: 26, cfg: 1 });
    }
    writeFileSync(b, JSON.stringify(out, null, 1));
    console.log(`wrote ${out.length} jobs to ${b}`);
  } else console.log(prompt(a, Number(b ?? 0)));
}
