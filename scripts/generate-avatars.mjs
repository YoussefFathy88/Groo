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
  // a21-a24 (2026-12-01, "Cap avatars 3A"): short hair + a baseball cap drawn by us (see drawCap).
  ['a21', 'sides', 'tan', 'black', { facialHair: 'beardMedium', cap: '15a655' }],
  ['a22', 'theCaesar', 'dark', 'black', { cap: '2f3437' }],
  ['a23', 'theCaesarAndSidePart', 'light', 'brown', { facialHair: 'beardLight', cap: '1f3a68' }],
  ['a24', 'shortRound', 'brown', 'black', { cap: 'e0393e' }],
];

// Avataaars has no baseball cap, so we draw one in the same flat style and layer it right after
// the hair ("top") group, in the avatar's own coordinates (head centre x=132, top of head y=36).
// Crown (cap colour) with seams and a top button, then the brim seen from the front (darker).
const shade = (hex, f) =>
  '#' + [0, 2, 4].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');
const drawCap = (hex) => {
  const c = `#${hex}`, dark = shade(hex, 0.72), seam = shade(hex, 0.82);
  return (
    '<g>' +
    // soft shadow of the brim on the forehead
    '<path d="M76 92 Q132 84 188 92 L186 100 Q132 92 78 100Z" fill="#000" fill-opacity=".12"/>' +
    // crown: a low dome over the hair, its front edge curving up a little above the brim
    `<path d="M68 88 C66 48 94 20 132 20 C170 20 198 48 196 88 Q132 70 68 88Z" fill="${c}"/>` +
    // seams + front panel highlight
    `<path d="M132 22 C114 34 106 56 104 78 M132 22 C150 34 158 56 160 78" stroke="${seam}" stroke-width="2.5" fill="none" stroke-linecap="round"/>` +
    '<path d="M132 24 C116 35 109 55 107 77 Q132 72 157 77 C155 55 148 35 132 24Z" fill="#fff" fill-opacity=".1"/>' +
    // button on top
    `<ellipse cx="132" cy="21" rx="7" ry="4" fill="${dark}"/>` +
    // brim, seen from the front: thick in the middle (it points at you), thin at the sides
    `<path d="M58 90 Q132 62 206 90 Q206 96 200 97 Q132 106 64 97 Q58 96 58 90Z" fill="${dark}"/>` +
    `<path d="M62 90 Q132 66 202 90" stroke="#fff" stroke-opacity=".2" stroke-width="2" fill="none"/>` +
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
  const out = ex.cap ? svg.replace('<g transform="translate(49 72)">', drawCap(ex.cap) + '$&') : svg;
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
