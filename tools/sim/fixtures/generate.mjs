// Generates the fixture photos and the tiny MP4 (nothing is downloaded). Run once: node fixtures/generate.mjs
// Photos are drawn in the simulator's own Chromium. The video is VP9 encoded by the ffmpeg build that ships with
// Playwright (WebM only), then re-wrapped as MP4 by the small muxer below, so it plays in Chromium and starts with `ftyp`.
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { readdirSync, readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pw = join(homedir(), '.cache', 'ms-playwright');
const find = (prefix, rel) => { const d = readdirSync(pw).filter(n => n.startsWith(prefix)).sort().pop(); if (!d) throw new Error('missing ' + prefix); return join(pw, d, rel(join(pw, d))); };
const shell = find('chromium_headless_shell-', d => { const s = readdirSync(d).find(n => n.startsWith('chrome-headless-shell')); return join(s, 'chrome-headless-shell'); });

// ---- photos ----
const browser = await chromium.launch({ executablePath: shell, args: ['--no-sandbox'] });
const page = await browser.newPage();
const photos = [
  { name: 'harbour.jpg', w: 960, h: 640, sky: ['#7fb8e6', '#f6e3c1'], sea: '#2c5d7c', sun: '#f4b942', label: 'Harbour' },
  { name: 'market.jpg', w: 800, h: 800, sky: ['#f7c59f', '#efefd0'], sea: '#7a9e7e', sun: '#e4572e', label: 'Market' },
  { name: 'workshop.jpg', w: 1200, h: 800, sky: ['#b8c0ff', '#ffd6e0'], sea: '#4a4e69', sun: '#ffffff', label: 'Workshop' },
  { name: 'wide-panorama.jpg', w: 3000, h: 1200, sky: ['#9bc1bc', '#f4f1bb'], sea: '#5d576b', sun: '#ed6a5a', label: 'Panorama (3000 px wide: the app scales it to 2000)' },
];
for (const p of photos) {
  const b64 = await page.evaluate(async p => {
    const c = new OffscreenCanvas(p.w, p.h), g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, p.h * 0.65); sky.addColorStop(0, p.sky[0]); sky.addColorStop(1, p.sky[1]);
    g.fillStyle = sky; g.fillRect(0, 0, p.w, p.h);
    g.fillStyle = p.sun; g.beginPath(); g.arc(p.w * 0.72, p.h * 0.3, p.h * 0.12, 0, 7); g.fill();
    g.fillStyle = p.sea; g.fillRect(0, p.h * 0.65, p.w, p.h * 0.35);
    g.fillStyle = 'rgba(255,255,255,.35)';
    for (let i = 0; i < 9; i++) g.fillRect(p.w * (0.05 + i * 0.1), p.h * (0.7 + (i % 3) * 0.08), p.w * 0.06, p.h * 0.012);
    // No words drawn into the picture: testers read a painted "Harbour" as a caption the app had added. `label` only names the fixture.
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  }, p);
  writeFileSync(join(here, p.name), Buffer.from(b64, 'base64'));
  console.log('wrote', p.name, Buffer.from(b64, 'base64').length, 'bytes');
}
await browser.close();

// ---- video ----
const W = 160, H = 96, FPS = 10, N = 20;
const browser2 = await chromium.launch({ executablePath: shell, args: ['--no-sandbox'] });
const page2 = await browser2.newPage();
const jpegs = await page2.evaluate(async ({ W, H, N }) => {
  const out = [];
  for (let f = 0; f < N; f++) {
    const c = new OffscreenCanvas(W, H), g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#285a96'); bg.addColorStop(1, '#5aa7c9');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = '#f4b942'; g.beginPath(); g.arc((f / N) * W, H / 2, 18, 0, 7); g.fill();
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i++) s += String.fromCharCode(buf[i]);
    out.push(btoa(s));
  }
  return out;
}, { W, H, N });
await browser2.close();
const frames = Buffer.concat(jpegs.map(j => Buffer.from(j, 'base64')));
const ffmpeg = find('ffmpeg-', () => 'ffmpeg-linux');
const tmp = mkdtempSync(join(tmpdir(), 'pwsim-'));
const webm = join(tmp, 'clip.webm');
const source = join(tmp, 'frames.mjpeg');
writeFileSync(source, frames);
const enc = spawnSync(ffmpeg, ['-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', source, '-c:v', 'libvpx-vp9', '-b:v', '80k', '-deadline', 'realtime', '-cpu-used', '8', '-g', '10', '-pix_fmt', 'yuv420p', '-an', '-y', webm]);
if (enc.status !== 0 || !existsSync(webm)) throw new Error('ffmpeg failed: ' + enc.stderr);
const samples = webmFrames(readFileSync(webm));
writeFileSync(join(here, 'clip.mp4'), mp4(samples, W, H, FPS));
console.log('wrote clip.mp4', samples.length, 'frames');

function webmFrames(buf) {
  const out = [];
  const vint = (pos, keepMarker) => { let len = 1; while (len <= 8 && !(buf[pos] & (0x80 >> (len - 1)))) len++; let v = keepMarker ? buf[pos] : buf[pos] & (0xff >> len); for (let i = 1; i < len; i++) v = v * 256 + buf[pos + i]; return { v, len, unknown: !keepMarker && v === 2 ** (7 * len) - 1 }; };
  const walk = (start, end) => {
    let pos = start;
    while (pos < end) {
      const id = vint(pos, true), size = vint(pos + id.len, false);
      const body = pos + id.len + size.len, stop = size.unknown ? end : body + size.v;
      if (id.v === 0x18538067 || id.v === 0x1f43b675 || id.v === 0xa0) walk(body, stop);
      else if (id.v === 0xa3 || id.v === 0xa1) {
        const track = vint(body, false);
        const flags = buf[body + track.len + 2];
        out.push({ data: buf.subarray(body + track.len + 3, stop), key: id.v === 0xa3 ? !!(flags & 0x80) : out.length === 0 });
      }
      pos = stop;
    }
  };
  walk(0, buf.length);
  return out;
}
function mp4(samples, w, h, fps) {
  const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; }, u16 = n => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
  const box = (type, ...kids) => { const body = Buffer.concat(kids); return Buffer.concat([u32(8 + body.length), Buffer.from(type), body]); };
  const full = (type, version, flags, ...kids) => box(type, Buffer.from([version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255]), ...kids);
  const scale = 1000, step = scale / fps, duration = samples.length * step;
  const matrix = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));
  const compat = ['isom', 'iso2', 'avc1', 'mp41'];
  const ftyp = box('ftyp', Buffer.from('isom'), u32(512), ...compat.map(c => Buffer.from(c)));
  const mvhd = full('mvhd', 0, 0, u32(0), u32(0), u32(scale), u32(duration), u32(0x10000), u16(0x100), Buffer.alloc(10), matrix, Buffer.alloc(24), u32(2));
  const tkhd = full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(duration), Buffer.alloc(8), u16(0), u16(0), u16(0), u16(0), matrix, u32(w << 16), u32(h << 16));
  const mdhd = full('mdhd', 0, 0, u32(0), u32(0), u32(scale), u32(duration), u16(0x55c4), u16(0));
  const hdlr = full('hdlr', 0, 0, u32(0), Buffer.from('vide'), Buffer.alloc(12), Buffer.from('VideoHandler\0'));
  const vmhd = full('vmhd', 0, 1, Buffer.alloc(8));
  const dinf = box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1)));
  const vpcC = full('vpcC', 1, 0, Buffer.from([0, 10, 0x82, 2, 2, 2]), u16(0));
  const entry = box('vp09', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(w), u16(h), u32(0x480000), u32(0x480000), u32(0), u16(1), Buffer.alloc(32), u16(0x18), u16(0xffff), vpcC);
  const stsd = full('stsd', 0, 0, u32(1), entry);
  const stts = full('stts', 0, 0, u32(1), u32(samples.length), u32(step));
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const stss = full('stss', 0, 0, u32(keys.length), ...keys.map(u32));
  const stsc = full('stsc', 0, 0, u32(1), u32(1), u32(samples.length), u32(1));
  const stsz = full('stsz', 0, 0, u32(0), u32(samples.length), ...samples.map(s => u32(s.data.length)));
  const moovWith = offset => box('moov', mvhd, box('trak', tkhd, box('mdia', mdhd, hdlr, box('minf', vmhd, dinf, box('stbl', stsd, stts, stss, stsc, stsz, full('stco', 0, 0, u32(1), u32(offset)))))));
  const moovSize = moovWith(0).length;
  const mdat = box('mdat', ...samples.map(s => s.data));
  return Buffer.concat([ftyp, moovWith(ftyp.length + moovSize + 8), mdat]);
}
