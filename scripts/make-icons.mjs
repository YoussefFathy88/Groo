// Dev-time only: builds app icons + favicons from assets/brand/groo-logo.png (the "G" + arrow mark).
// Not a project dependency. Run with a temporary sharp install:
//   SHARP_DIR=/path/to/folder-with-node_modules node scripts/make-icons.mjs
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const sharp = createRequire(`${process.env.SHARP_DIR}/`)('sharp');
const SRC = 'assets/brand/groo-logo.png';
// The wordmark is unreadable at 48px, so icons use the "G" + arrow part (left ~55% of the logo).
const MARK = { left: 0, top: 0, width: 660, height: 406 };
const OUT = 'assets/images';
mkdirSync(OUT, { recursive: true });

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

// The first "o" starts under the arrow tip, so cut its edge out of the crop.
const HOLE = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="660" height="406"><circle cx="727" cy="275" r="156" fill="#000"/></svg>');
const cropped = await sharp(SRC).extract(MARK).png().toBuffer();
const markSource = await sharp(cropped)
  .composite([{ input: HOLE, blend: 'dest-out' }])
  .png()
  .toBuffer();

async function mark(size, scale, background) {
  const inner = Math.round(size * scale);
  const m = await sharp(markSource).resize({ width: inner, height: inner, fit: 'contain', background: CLEAR }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: m, gravity: 'centre' }])
    .png();
}

await (await mark(1024, 0.78, WHITE)).flatten({ background: WHITE }).toFile(`${OUT}/icon.png`);
// Adaptive icon: the safe zone is the middle 66%, so the mark stays inside ~60%.
await (await mark(1024, 0.6, CLEAR)).toFile(`${OUT}/android-icon-foreground.png`);
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: WHITE } }).png().toFile(`${OUT}/android-icon-background.png`);
// Monochrome (themed icons): the mark as a single flat color.
const fg = await (await mark(1024, 0.6, CLEAR)).toBuffer();
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } })
  .composite([{ input: fg, blend: 'dest-in' }])
  .png()
  .toFile(`${OUT}/android-icon-monochrome.png`);
await (await mark(1024, 0.6, WHITE)).flatten({ background: WHITE }).toFile(`${OUT}/splash-icon.png`);
for (const s of [48, 192, 512]) await (await mark(s, 0.88, WHITE)).toFile(`${OUT}/favicon-${s}.png`);
await (await mark(48, 0.88, WHITE)).toFile(`${OUT}/favicon.png`);
await (await mark(180, 0.8, WHITE)).flatten({ background: WHITE }).toFile(`${OUT}/apple-touch-icon.png`);
console.log('icons done');
