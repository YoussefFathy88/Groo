// One-time dev script: generates the 24 Groo avatars (DiceBear "avataaars") as static SVG files.
// Not part of the app. The app never depends on DiceBear at runtime.
//
//   mkdir %TEMP%\db && cd %TEMP%\db && npm init -y && npm i @dicebear/core@9.4.3 @dicebear/collection@9.4.2
//   set DICEBEAR_DIR=%TEMP%\db && node scripts/generate-avatars.mjs
//
// Pinned versions: @dicebear/core 9.4.3, @dicebear/collection 9.4.2 (the SVGs depend on them).
// Writes assets/avatars/<key>.svg and src/data/avatarSvgs.ts (the SVG strings, so web and native
// need no file loader). Avataaars by Pablo Stanley; DiceBear is MIT. See assets/avatars/README.md.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(process.env.DICEBEAR_DIR ?? '.', 'x.js'));
const { createAvatar } = require('@dicebear/core');
const { avataaars } = require('@dicebear/collection');

const skin = { dark: '614335', brown: 'ae5d29', tan: 'd08b5b', light: 'edb98a', pale: 'ffdbb4' };
const hair = { black: '2c1b18', brown: '4a312c', auburn: '724133', blond: 'd6b370', red: 'c93305' };
const bg = ['d4f1e0', 'fff1cc', 'dbe8ff', 'ffe0e0', 'efe0ff', 'd9f5f2'];

// key, top, skin, hair/hat color, extras. About half boys/men, half girls/women, mixed looks.
const specs = [
  ['a01', 'shortFlat', 'tan', 'black', { facialHair: 'beardMedium' }],
  ['a02', 'theCaesar', 'light', 'brown', {}],
  ['a03', 'shortCurly', 'dark', 'black', {}],
  ['a04', 'shaggy', 'pale', 'blond', { accessories: 'round' }],
  ['a05', 'sides', 'brown', 'black', { facialHair: 'beardLight' }],
  ['a06', 'turban', 'tan', 'e6e6e6', {}],
  ['a07', 'fro', 'dark', 'black', { accessories: 'prescription02' }],
  ['a08', 'shortWaved', 'light', 'red', {}],
  ['a09', 'shortRound', 'tan', 'brown', { facialHair: 'beardMajestic' }],
  ['a10', 'hat', 'pale', '25557c', {}],
  ['a11', 'hijab', 'tan', '65c9ff', {}],
  ['a12', 'hijab', 'light', 'ffafb9', {}],
  ['a13', 'hijab', 'brown', 'a7ffc4', {}],
  ['a14', 'longButNotTooLong', 'pale', 'auburn', {}],
  ['a15', 'curly', 'dark', 'black', {}],
  ['a16', 'bun', 'tan', 'brown', { accessories: 'prescription01' }],
  ['a17', 'straight01', 'light', 'blond', {}],
  ['a18', 'bob', 'brown', 'black', {}],
  ['a19', 'bigHair', 'tan', 'black', {}],
  ['a20', 'frida', 'pale', 'red', {}],
  // a21-a24 (2026-12-01, "Cap avatars 3A"): short hair + a backwards baseball cap drawn by us (see drawCap).
  // gap = what shows through the snapback opening: 'hair' (default) or 'skin' (when hair and cap are both dark).
  ['a21', 'sides', 'tan', 'black', { facialHair: 'beardLight', cap: '3a3f44' }],
  ['a22', 'theCaesar', 'dark', 'black', { cap: '15a655' }],
  ['a23', 'theCaesarAndSidePart', 'light', 'brown', { facialHair: 'beardMedium', cap: '1f3a68' }],
  ['a24', 'shortRound', 'brown', 'black', { cap: '1b1b1d', gap: 'skin' }],
];

// Avataaars has no baseball cap, so we draw one in the same flat style and layer it right after
// the hair ("top") group, in the avatar's own coordinates (head circle centre 132,92, radius 56).
// The cap is worn BACKWARDS (Joee, 2026-12-01): a snug dome sitting above the eyebrows, the
// snapback opening (arch) at the front with a thin strap and a light gray metal buckle, and only a
// small sliver of the brim peeking out behind the head on one side. Flat fills, one darker shade.
const shade = (hex, f) =>
  '#' + [0, 2, 4].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * f)).toString(16).padStart(2, '0')).join('');
const drawCap = (hex, gapFill) => {
  const c = `#${hex}`, dark = shade(hex, 0.62); // one darker shade for seams, binding, band and strap
  return (
    '<g>' +
    // brim sliver behind the head (right side), drawn first so the dome overlaps it
    `<path d="M178 70 Q196 66 210 72 Q206 80 192 82Z" fill="${dark}"/>` +
    // soft shadow of the cap edge on the forehead
    '<path d="M72 84 Q132 70 192 84 L190 89 Q132 76 74 89Z" fill="#000" fill-opacity=".1"/>' +
    // dome: hugs the head, front edge curves up a little in the middle, well above the eyebrows
    `<path d="M70 85 C66 44 96 22 132 22 C168 22 198 44 194 85 Q132 70 70 85Z" fill="${c}"/>` +
    // panel seams and top button
    `<path d="M132 23 C110 34 100 52 96 79 M132 23 C154 34 164 52 168 79" stroke="${dark}" stroke-width="2.5" fill="none" stroke-linecap="round"/>` +
    `<ellipse cx="132" cy="23" rx="7" ry="3.5" fill="${dark}"/>` +
    // snapback opening: an arch showing hair/forehead, edged with darker binding tape
    `<path d="M105 80 L105 58 Q105 38 132 38 Q159 38 159 58 L159 80Z" fill="${gapFill}" stroke="${dark}" stroke-width="3.5" stroke-linejoin="round"/>` +
    // band along the bottom edge
    `<path d="M70 85 Q132 70 194 85" stroke="${dark}" stroke-width="4" fill="none" stroke-linecap="round"/>` +
    // strap across the opening + metal buckle on one side
    `<rect x="101" y="64" width="62" height="9" rx="2" fill="${dark}"/>` +
    '<rect x="137" y="59.5" width="18" height="18" rx="2" fill="#d4d7db"/>' +
    '<rect x="142" y="64" width="8" height="9" rx="1" fill="#8a9097"/>' +
    '</g>'
  );
};

mkdirSync(join(root, 'assets', 'avatars'), { recursive: true });
const entries = [];
specs.forEach(([key, top, s, h, ex], i) => {
  const color = hair[h] ?? h;
  const svg = createAvatar(avataaars, {
    seed: key,
    style: ['circle'],
    top: [top],
    topProbability: 100,
    skinColor: [skin[s]],
    hairColor: [color],
    hatColor: [color],
    facialHair: ex.facialHair ? [ex.facialHair] : undefined,
    facialHairProbability: ex.facialHair ? 100 : 0,
    facialHairColor: [color],
    accessories: ex.accessories ? [ex.accessories] : undefined,
    accessoriesProbability: ex.accessories ? 100 : 0,
    clothing: [['hoodie', 'shirtCrewNeck', 'collarAndSweater', 'graphicShirt', 'shirtVNeck'][i % 5]],
    clothesColor: [['5199e4', 'ff5c5c', '3c4f5c', 'a7ffc4', 'ffafb9', '25557c'][i % 6]],
    clothingGraphic: ['bear'],
    eyes: ['default'],
    eyebrows: ['defaultNatural'],
    mouth: ['smile'],
    backgroundColor: [bg[i % bg.length]],
  }).toString().replace(/<metadata[\s\S]*?<\/metadata>/, '');
  const gap = ex.gap === 'skin' ? `#${skin[s]}` : `#${color}`;
  const out = ex.cap ? svg.replace('<g transform="translate(49 72)">', drawCap(ex.cap, gap) + '$&') : svg;
  if (ex.cap && out === svg) throw new Error(`${key}: cap anchor not found`);
  writeFileSync(join(root, 'assets', 'avatars', `${key}.svg`), out);
  entries.push([key, out]);
});

const ts =
  '// GENERATED by scripts/generate-avatars.mjs. Do not edit by hand.\n' +
  '// Avataaars by Pablo Stanley, via DiceBear (MIT). See assets/avatars/README.md.\n' +
  'export const AVATAR_SVGS: Record<string, string> = {\n' +
  entries.map(([k, svg]) => `  ${k}: ${JSON.stringify(svg)},`).join('\n') +
  '\n};\n';
writeFileSync(join(root, 'src', 'data', 'avatarSvgs.ts'), ts);
console.log(`wrote ${entries.length} avatars`);
