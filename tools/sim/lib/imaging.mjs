// JPEG work Android does with Bitmap/ImageDecoder, done with the browser's canvas.
export class Imaging {
  constructor(page) { this.page = page; }
  /** Decode any image, scale so the long edge is at most maxEdge, encode as JPEG. */
  async jpeg(buffer, { maxEdge = 0, quality = 0.85 } = {}) {
    const out = await this.page.evaluate(async ({ data, maxEdge, quality }) => {
      const bin = atob(data), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      let bitmap;
      try { bitmap = await createImageBitmap(new Blob([bytes])); } catch { return null; }
      const long = Math.max(bitmap.width, bitmap.height);
      const scale = maxEdge && long > maxEdge ? maxEdge / long : 1;
      const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    }, { data: Buffer.from(buffer).toString('base64'), maxEdge, quality });
    return out ? Buffer.from(out, 'base64') : null;
  }
  async size(buffer) {
    return this.page.evaluate(async data => {
      const bin = atob(data), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      try { const b = await createImageBitmap(new Blob([bytes])); return [b.width, b.height]; } catch { return null; }
    }, Buffer.from(buffer).toString('base64'));
  }
}
