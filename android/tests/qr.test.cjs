// Run with: node --test android/tests/qr.test.cjs
// The QR code on the poster comes from vendor/qrcode.js. This reads its matrices back the way the QR specification
// says a reader does (function patterns, format bits, unmasking, de-interleaving, Reed-Solomon check, byte mode), so a wrong code fails here.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const qrcode = require(path.join(__dirname, '../app/src/main/assets/ui/vendor/qrcode.js'));

// Level M, versions 1 to 10: EC codewords per block, then [blocks, data codewords per block] groups.
const M = { 1: [10, [1, 16]], 2: [16, [1, 28]], 3: [26, [1, 44]], 4: [18, [2, 32]], 5: [24, [2, 43]], 6: [16, [4, 27]], 7: [18, [4, 31]], 8: [22, [2, 38], [2, 39]], 9: [22, [3, 36], [2, 37]], 10: [26, [4, 43], [1, 44]] };
const ALIGN = { 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;

function matrix(text) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c) ? 1 : 0));
}
const MASKS = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => (r * c) % 2 + (r * c) % 3 === 0, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0];
// The 15 format bits for level M (bits 00) and a mask: 5 data bits, BCH(15,5), xor 101010000010010.
function formatWord(mask) {
  const data = (0 << 3) | mask;
  let d = data << 10;
  for (let i = 14; i >= 10; i--) if (d >> i & 1) d ^= 0x537 << (i - 10);
  return ((data << 10) | d) ^ 0x5412;
}
function functionModules(v) {
  const n = 17 + 4 * v, f = Array.from({ length: n }, () => Array(n).fill(false));
  const box = (r0, c0, h, w) => { for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) if (r >= 0 && c >= 0 && r < n && c < n) f[r][c] = true; };
  box(0, 0, 9, 9); box(0, n - 8, 9, 8); box(n - 8, 0, 8, 9);
  for (let i = 0; i < n; i++) f[6][i] = f[i][6] = true;
  const a = ALIGN[v] || [];
  for (const r of a) for (const c of a) if (!((r === 6 && c === 6) || (r === 6 && c === a.at(-1)) || (r === a.at(-1) && c === 6))) box(r - 2, c - 2, 5, 5);
  if (v >= 7) { box(0, n - 11, 6, 3); box(n - 11, 0, 3, 6); }
  return f;
}
function read(m) {
  const n = m.length, v = (n - 17) / 4;
  assert.ok(Number.isInteger(v) && v >= 1 && v <= 10, 'size ' + n);
  // Finders with separators, timing, dark module.
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
    const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
    assert.equal(m[r0 + r][c0 + c], ring === 2 ? 0 : 1, 'finder');
  }
  for (let i = 0; i < 8; i++) { assert.equal(m[7][i], 0); assert.equal(m[i][7], 0); assert.equal(m[7][n - 1 - i], 0); assert.equal(m[i][n - 8], 0); assert.equal(m[n - 8][i], 0); assert.equal(m[n - 1 - i][7], 0); }
  for (let i = 8; i < n - 8; i++) { assert.equal(m[6][i], 1 - i % 2, 'timing row'); assert.equal(m[i][6], 1 - i % 2, 'timing column'); }
  assert.equal(m[n - 8][8], 1, 'dark module');
  const a = ALIGN[v] || [];
  for (const r of a) for (const c of a) if (!((r === 6 && c === 6) || (r === 6 && c === a.at(-1)) || (r === a.at(-1) && c === 6)))
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) assert.equal(m[r + y][c + x], Math.max(Math.abs(x), Math.abs(y)) === 1 ? 0 : 1, 'alignment');
  // Both copies of the format bits say level M and one mask.
  const bit = (r, c) => m[r][c];
  const one = [[0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]];
  const two = [...Array.from({ length: 8 }, (_, i) => [8, n - 1 - i]), ...Array.from({ length: 7 }, (_, i) => [n - 7 + i, 8])];
  const word = cells => cells.reduce((w, [r, c], i) => w | bit(r, c) << i, 0);
  const mask = [0, 1, 2, 3, 4, 5, 6, 7].find(k => formatWord(k) === word(one));
  assert.notEqual(mask, undefined, 'format bits are not level M with a valid mask');
  assert.equal(word(two), word(one), 'format copies differ');
  // Version bits (7 and up): BCH(18,6) of the version, in both corners.
  if (v >= 7) {
    let d = v << 12; for (let i = 17; i >= 12; i--) if (d >> i & 1) d ^= 0x1f25 << (i - 12);
    const want = v << 12 | d;
    let x = 0, y = 0;
    for (let i = 0; i < 18; i++) { x |= m[Math.floor(i / 3)][n - 11 + i % 3] << i; y |= m[n - 11 + i % 3][Math.floor(i / 3)] << i; }
    assert.equal(x, want); assert.equal(y, want);
  }
  // vendor/qrcode.js picks its mask by an older penalty rule than ISO 18004 (3x3 blocks), so the mask is only required to be a valid one that the format bits name.
  const f = functionModules(v);
  const plain = m.map((row, r) => row.map((b, c) => f[r][c] || !MASKS[mask](r, c) ? b : b ^ 1));
  // Codewords, in the zigzag order, unmasked.
  const bits = [];
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) {
    if (c === 6) c--;
    for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const cc of [c, c - 1]) if (!f[r][cc]) bits.push(plain[r][cc]); }
  }
  const [ec, ...groups] = M[v], sizes = groups.flatMap(([count, data]) => Array(count).fill(data));
  const total = sizes.reduce((a, b) => a + b + ec, 0);
  assert.ok(bits.length >= total * 8 && bits.length - total * 8 < 8, 'codeword count');
  const words = Array.from({ length: total }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));
  // De-interleave: data codewords column by column, then the EC codewords.
  const blocks = sizes.map(() => []), most = Math.max(...sizes);
  let k = 0;
  for (let i = 0; i < most; i++) sizes.forEach((s, b) => { if (i < s) blocks[b].push(words[k++]); });
  for (let i = 0; i < ec; i++) sizes.forEach((s, b) => blocks[b].push(words[k++]));
  // Every block is a multiple of the generator: its syndromes at alpha^0 .. alpha^(ec-1) are zero.
  blocks.forEach((blk, b) => { for (let j = 0; j < ec; j++) { let s = 0; for (const w of blk) s = mul(s, EXP[j]) ^ w; assert.equal(s, 0, 'block ' + b + ' syndrome ' + j); } });
  // Byte mode: 0100, a length of 8 bits (16 from version 10), the bytes, a terminator.
  const data = blocks.flatMap((blk, b) => blk.slice(0, sizes[b])).flatMap(w => w.toString(2).padStart(8, '0').split('').map(Number));
  const take = (len, at) => parseInt(data.slice(at, at + len).join(''), 2);
  assert.equal(take(4, 0), 4, 'byte mode');
  const lenBits = v >= 10 ? 16 : 8, len = take(lenBits, 4);
  const text = Buffer.from(Array.from({ length: len }, (_, i) => take(8, 4 + lenBits + 8 * i))).toString('utf8');
  return { v, mask, text };
}

test('addresses of every length the poster shows come back from their own matrix, version and mask included', () => {
  const urls = [
    'https://pocketweb.party/',
    'https://anna.pocketweb.party/',
    'http://192.168.1.5:8080/',
    'https://le-petit-four-et-ses-amis.pocketweb.party/',
    'https://pocketweb.party/s/' + 'ab12'.repeat(16) + '/',
    'https://pocketweb.party/s/' + '0f9e'.repeat(16) + '/pages/about.html?ref=poster&utm_source=flyer',
    'https://pocketweb.party/s/' + 'c3d4'.repeat(16) + '/' + 'x'.repeat(100),
    'https://pocketweb.party/s/' + 'c3d4'.repeat(16) + '/' + 'y'.repeat(116),
    'https://pocketweb.party/' + 'z'.repeat(188),
  ];
  const seen = new Set();
  for (const url of urls) {
    const got = read(matrix(url));
    assert.equal(got.text, url);
    seen.add(got.v);
  }
  assert.ok(seen.size >= 6, 'versions covered: ' + [...seen]);
  assert.ok(Math.min(...seen) <= 2 && Math.max(...seen) >= 9, 'versions covered: ' + [...seen]);
});
