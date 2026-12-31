// Small helpers shared by the simulator modules.
import { randomBytes } from 'node:crypto';

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const nowSec = () => Math.floor(Date.now() / 1000);
export const randomHex = n => randomBytes(n).toString('hex');
export const isHex = (s, n) => typeof s === 'string' && new RegExp('^[0-9a-f]{' + n + '}$').test(s);
export const parse = text => { try { return JSON.parse(text); } catch { return null; } };
// org.json optString/optLong/optBoolean behave leniently; these mirror that.
export const str = v => (v === undefined || v === null ? '' : typeof v === 'string' ? v : String(v));
export const num = v => { const n = Number(v); return Number.isFinite(n) ? Math.trunc(n) : 0; };
export const codePoints = s => [...s].length;
export const take = (s, n) => [...s].slice(0, n).join('');
/** FeedParser.cut: at most n characters; a longer text ends at the last whole word with an ellipsis, never mid-word. */
export function cut(text, n) {
  const flat = str(text).trim(), chars = [...flat];
  if (chars.length <= n) return flat;
  const head = chars.slice(0, n - 1).join(''), space = head.lastIndexOf(' ');
  return head.slice(0, space >= head.length / 2 ? space : head.length).replace(/[ ,;:.-]+$/, '') + '\u2026';
}
export const ctrl = /[\p{Cc}\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu;
export function clip(value, n = 300) {
  const s = typeof value === 'string' ? value : JSON.stringify(value);
  return s && s.length > n ? s.slice(0, n) + '...(' + s.length + ')' : s;
}
