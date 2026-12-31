import { createRequire } from 'module';
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
const require = createRequire(import.meta.url);
const { Resvg } = (() => {
  try { return require('@resvg/resvg-js'); }
  catch { return require('/tmp/resvg/node_modules/@resvg/resvg-js'); }
})();

const root = '/workspace';
const phone = `
  <g transform="rotate(-9 512 520)">
    <g fill="none" stroke="#E2875A" stroke-linecap="round" stroke-width="40">
      <path d="M436 222a108 108 0 0 1 152 0"/>
      <path d="M374 160a196 196 0 0 1 276 0" opacity=".45"/>
    </g>
    <rect x="397" y="286" width="230" height="420" rx="54" fill="#FFFDF8" stroke="#163D2E" stroke-width="26"/>
    <rect x="430" y="320" width="164" height="360" rx="28" fill="#E2875A"/>
    <g fill="none" stroke="#FFFDF8" stroke-width="10" stroke-linecap="round">
      <circle cx="512" cy="424" r="44"/>
      <path d="M468 424h88M512 380c-18 22-18 66 0 88M512 380c18 22 18 66 0 88"/>
    </g>
  </g>`;
const phoneSmall = `
  <g transform="rotate(-9 512 520)">
    <g fill="none" stroke="#E2875A" stroke-linecap="round" stroke-width="40">
      <path d="M436 222a108 108 0 0 1 152 0"/>
    </g>
    <rect x="397" y="286" width="230" height="420" rx="54" fill="#FFFDF8" stroke="#163D2E" stroke-width="26"/>
    <rect x="430" y="320" width="164" height="360" rx="28" fill="#E2875A"/>
    <g fill="none" stroke="#FFFDF8" stroke-width="14" stroke-linecap="round">
      <circle cx="512" cy="424" r="44"/>
      <path d="M468 424h88M512 380c-18 22-18 66 0 88M512 380c18 22 18 66 0 88"/>
    </g>
  </g>`;
const pocket = `<path d="M252 528Q252 500 280 500H744Q772 500 772 528V672Q772 772 676 812L548 862Q512 876 476 862L348 812Q252 772 252 672Z" fill="#163D2E"/>`;
const stitch = `<path d="M300 548H724V666Q724 740 656 768L540 814Q512 824 484 814L368 768Q300 740 300 666Z" fill="none" stroke="#F7F2E8" stroke-width="12" stroke-dasharray="26 22" stroke-linecap="round" opacity=".55"/>`;
const scaled = (inner) => `<g transform="translate(512 512) scale(1.12) translate(-512 -512)">${inner}</g>`;

function svg(size, body) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${body}</svg>`;
}

const full = (size) => svg(size, `<rect width="${size}" height="${size}" fill="#F7F2E8"/>
  <g transform="translate(${size / 2} ${size / 2}) scale(${size / 1024}) translate(-512 -512)">${scaled(phone + pocket + stitch)}</g>`);

const foreground = svg(108, `<g transform="translate(54 54) scale(0.062) translate(-512 -520)">${scaled(phone + pocket + stitch)}</g>`);

const small = (size) => svg(size, `<rect width="${size}" height="${size}" fill="#F7F2E8"/>
  <g transform="translate(${size / 2} ${size * 0.54}) scale(${size / 1024 * 1.05}) translate(-512 -530)">${scaled(phoneSmall + pocket)}</g>`);

const mono = svg(108, `<defs><mask id="m">
  <rect width="108" height="108" fill="#000"/>
  <g transform="translate(54 54) scale(0.062) translate(-512 -520)">
    <g transform="translate(512 512) scale(1.12) translate(-512 -512)" fill="#fff" stroke="#fff">
      <g transform="rotate(-9 512 520)">
        <path d="M436 222a108 108 0 0 1 152 0" fill="none" stroke="#fff" stroke-width="46" stroke-linecap="round"/>
        <rect x="397" y="286" width="230" height="420" rx="54" fill="#fff"/>
        <rect x="430" y="320" width="164" height="360" rx="28" fill="#000"/>
        <g fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round">
          <circle cx="512" cy="424" r="44"/>
          <path d="M468 424h88M512 380c-18 22-18 66 0 88M512 380c18 22 18 66 0 88"/>
        </g>
      </g>
      <path d="M252 528Q252 500 280 500H744Q772 500 772 528V672Q772 772 676 812L548 862Q512 876 476 862L348 812Q252 772 252 672Z" fill="#fff"/>
    </g>
  </g>
</mask></defs>
<rect width="108" height="108" fill="#000" mask="url(#m)"/>`);

const notify = svg(108, `<g transform="translate(54 54) scale(0.062) translate(-512 -520)" fill="#fff" stroke="#fff">
  <g transform="translate(512 512) scale(1.12) translate(-512 -512)">
    <g transform="rotate(-9 512 520)">
      <path d="M436 222a108 108 0 0 1 152 0" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round"/>
      <rect x="397" y="286" width="230" height="420" rx="54"/>
    </g>
    <path d="M252 528Q252 500 280 500H744Q772 500 772 528V672Q772 772 676 812L548 862Q512 876 476 862L348 812Q252 772 252 672Z"/>
  </g>
</g>`);

function png(markup, file) {
  mkdirSync(dirname(file), { recursive: true });
  const width = Number(markup.match(/width="(\d+)"/)[1]);
  try {
    const resvg = new Resvg(markup, { fitTo: { mode: 'width', value: width }, background: 'rgba(0,0,0,0)' });
    writeFileSync(file, resvg.render().asPng());
  } catch (err) {
    writeFileSync('/tmp/bad.svg', markup);
    console.error('failed', file, err.message);
    const lines = markup.split('\n');
    console.error('line2', lines[1]);
    throw err;
  }
}

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const res = join(root, 'android/app/src/main/res');
for (const [name, scale] of Object.entries(densities)) {
  png(full(Math.round(48 * scale)), join(res, `mipmap-${name}/ic_launcher.png`));
  png(full(Math.round(48 * scale)), join(res, `mipmap-${name}/ic_launcher_round.png`));
  png(foreground.replace('width="108"', `width="${Math.round(108 * scale)}"`).replace('height="108"', `height="${Math.round(108 * scale)}"`), join(res, `mipmap-${name}/ic_launcher_foreground.png`));
  const monoSized = mono.replace('width="108"', `width="${Math.round(108 * scale)}"`).replace('height="108"', `height="${Math.round(108 * scale)}"`);
  png(monoSized, join(res, `drawable-${name}/ic_launcher_monochrome.png`));
  const note = notify.replace('width="108"', `width="${Math.round(24 * scale)}"`).replace('height="108"', `height="${Math.round(24 * scale)}"`);
  png(note, join(res, `drawable-${name}/ic_stat_pocket.png`));
}
png(full(512), join(root, 'mobile/brand/play-store-512.png'));
png(full(1024), join(root, 'ios/PocketWeb/Assets.xcassets/AppIcon.appiconset/AppIcon.png'));
png(small(32), join(root, 'website/favicon-32.png'));
png(small(16), join(root, 'website/favicon-16.png'));
png(small(180), join(root, 'website/apple-touch-icon.png'));
png(small(192), join(root, 'website/icon-192.png'));
png(small(512), join(root, 'website/icon-512.png'));
png(foreground.replace('width="108"', 'width="432"').replace('height="108"', 'height="432"'), join(root, 'mobile/brand/foreground-safezone.png'));
png(small(128), join(root, 'mobile/brand/icon-small.png'));
writeFileSync(join(root, 'mobile/brand/icon-fullbleed.svg'), full(1024));
writeFileSync(join(root, 'mobile/brand/icon-foreground.svg'), foreground);
writeFileSync(join(root, 'mobile/brand/icon-small.svg'), small(1024));
writeFileSync(join(root, 'mobile/brand/icon-monochrome.svg'), mono);
console.log('icons rendered');
