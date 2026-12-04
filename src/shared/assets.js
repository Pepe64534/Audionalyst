/* Where big files (workers, ffmpeg core) come from.
   Normal build: separate files next to index.html.
   Offline build (one single HTML file): they are embedded in <script type="text/plain" id="asset:NAME">
   tags, gzip-compressed and base64-encoded if binary, and turned into blob: URLs on first use. */
(function (AA) {
  'use strict';
  const cache = {};
  const TYPE = { js: 'text/javascript', wasm: 'application/wasm' };

  function b64(s) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
    const bin = atob(s), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  async function embedded(el) {
    if (el.dataset.enc !== 'b64') return el.textContent;
    let u8 = b64(el.textContent.replace(/\s+/g, ''));
    if (el.dataset.gz) u8 = new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    return u8;
  }

  const raw = {};
  /** Embedded content of an asset (Promise of string or Uint8Array), or null in the normal build.
      Needed in the offline file: a worker started from file:// may not load blob: URLs of the page. */
  AA.assetData = (name) => raw[name] || (raw[name] = (async () => {
    const el = document.getElementById('asset:' + name);
    if (!el) return null;
    const data = await embedded(el);
    el.remove();
    return data;
  })());

  /** URL of an asset (Promise). */
  AA.asset = (name) => cache[name] || (cache[name] = (async () => {
    const data = await AA.assetData(name);
    if (data == null) return new URL(name, location.href).href;
    return URL.createObjectURL(new Blob([data], { type: TYPE[name.split('.').pop()] || 'application/octet-stream' }));
  })());
})(globalThis.AA = globalThis.AA || {});
