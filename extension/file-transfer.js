(() => {
  // The base64 data and its metadata must fit in Chrome's 64 MiB message limit.
  const maxBytes = 47 * 1024 * 1024;

  async function encode(file) {
    if (!(file instanceof File) || file.size > maxBytes) {
      throw new Error('Choose an .eml file up to 47 MiB.');
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    let base64;
    if (typeof bytes.toBase64 === 'function') {
      base64 = bytes.toBase64();
    } else {
      const blocks = [];
      const blockSize = 24 * 1024;
      for (let offset = 0; offset < bytes.length; offset += blockSize) {
        blocks.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + blockSize))));
      }
      base64 = blocks.join('');
    }
    return { name: file.name, type: file.type, lastModified: file.lastModified, base64 };
  }

  function decode({ name, type, lastModified, base64 }) {
    const bytes = typeof Uint8Array.fromBase64 === 'function'
      ? Uint8Array.fromBase64(base64)
      : Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    return new File([bytes], name, { type, lastModified });
  }

  globalThis.sendToDotFiles = { encode, decode, maxBytes };
})();
