/* In-browser JPEG scan-mode worker.
   Message (from the page): { id, file?, bytes?, name, type, mode, quality, resize, background, recode }
   file is a File/Blob when the page can transfer one; bytes is an ArrayBuffer fallback.
   resize is the maximum width in pixels (the page's "width" control). recode forces a pixel re-encode.
   Reply: { id, ok, marker, width, height, bytes, path } or { id, error }.
   path is "coefficient" | "recode" | "unchanged". Marker is read from the bytes that are returned. */
/* The codec script is loaded lazily and guarded: a load failure is reported per job
   as "engine-load" (a connection or device problem), never as a damaged input file. */
let engineScriptReady = false;
let engineScriptError = "";
try {
  importScripts("./jpegtran.js");
  engineScriptReady = true;
} catch (err) {
  engineScriptError = String(err && err.message || err || "script load failed");
}

function framesOf(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const frames = [];
  if (u.length < 4 || u[0] !== 0xff || u[1] !== 0xd8) return frames;
  let i = 2;
  while (i + 1 < u.length) {
    if (u[i] !== 0xff) {
      i += 1;
      continue;
    }
    while (u[i + 1] === 0xff) i += 1;
    const marker = u[i + 1];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2;
      continue;
    }
    if (i + 3 >= u.length) break;
    const length = (u[i + 2] << 8) | u[i + 3];
    if (length < 2 || i + 2 + length > u.length) break;
    if (marker === 0xc0 || marker === 0xc2) {
      frames.push({
        marker: marker === 0xc0 ? "SOF0" : "SOF2",
        height: (u[i + 5] << 8) | u[i + 6],
        width: (u[i + 7] << 8) | u[i + 8],
      });
    }
    i += 2 + length;
  }
  return frames;
}

function readJpeg(bytes) {
  const frames = framesOf(bytes);
  if (!frames.length) return { marker: "", width: 0, height: 0 };
  return frames.reduce((best, frame) => (frame.width * frame.height >= best.width * best.height ? frame : best));
}

let jpegtranPromise = null;
function loadJpegtran() {
  if (!jpegtranPromise) {
    jpegtranPromise = createJpegtran({
      locateFile: (path) => new URL(path, self.location.href).href,
      noExitRuntime: true,
      noInitialRun: true,
      print: () => {},
      printErr: () => {},
    });
  }
  return jpegtranPromise;
}

// A codec that could not load (script fetch, WASM compile, memory) is an engine-load
// failure — a connection or device problem, never a damaged input file.
async function loadEngine() {
  if (!engineScriptReady) throw new Error("engine-load script: " + engineScriptError);
  try {
    return await loadJpegtran();
  } catch (err) {
    throw new Error("engine-load wasm: " + String(err && err.message || err || ""));
  }
}

function runTran(mod, input, mode) {
  const FS = mod.FS;
  const inName = "/in.jpg";
  const outName = "/out.jpg";
  try { FS.unlink(inName); } catch (e) {}
  try { FS.unlink(outName); } catch (e) {}
  FS.writeFile(inName, input);
  // This build has no -baseline switch: omitting -progressive writes baseline (SOF0).
  const args = ["-copy", "all", "-outfile", outName, inName];
  if (mode !== "baseline") args.splice(2, 0, "-progressive");
  const code = mod.callMain(args);
  if (code && code !== 0) throw new Error("jpegtran exit " + code);
  const out = FS.readFile(outName);
  try { FS.unlink(inName); } catch (e) {}
  try { FS.unlink(outName); } catch (e) {}
  return out;
}

async function decodePngGrayAlpha(raw) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  const compressed = [];
  while (offset + 12 <= raw.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...raw.subarray(offset + 4, offset + 8));
    const data = raw.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      if (data[8] !== 8 || data[9] !== 4 || data[10] !== 0 || data[11] !== 0 || data[12] !== 0) {
        throw new Error("Unsupported PNG fallback format");
      }
    } else if (type === "IDAT") compressed.push(data);
    offset += length + 12;
    if (type === "IEND") break;
  }
  if (!width || !height || !compressed.length) throw new Error("Invalid PNG");
  const stream = new Blob(compressed).stream().pipeThrough(new DecompressionStream("deflate"));
  const inflated = new Uint8Array(await new Response(stream).arrayBuffer());
  const stride = width * 2;
  if (inflated.length !== (stride + 1) * height) throw new Error("Invalid PNG data");
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const row = y * stride;
    const previous = row - stride;
    for (let x = 0; x < stride; x++) {
      const value = inflated[y * (stride + 1) + x + 1];
      const left = x >= 2 ? pixels[row + x - 2] : 0;
      const up = y ? pixels[previous + x] : 0;
      const upperLeft = y && x >= 2 ? pixels[previous + x - 2] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upperLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upperLeft);
        predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upperLeft;
      } else if (filter !== 0) throw new Error("Invalid PNG filter");
      pixels[row + x] = (value + predictor) & 255;
    }
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = pixels[i * 2];
    rgba[i * 4 + 3] = pixels[i * 2 + 1];
  }
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d").putImageData(new ImageData(rgba, width, height), 0, 0);
  return canvas;
}

async function decodeImage(blob, raw) {
  try {
    return await createImageBitmap(blob);
  } catch (error) {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (raw.length >= 8 && signature.every((value, index) => raw[index] === value)) {
      return decodePngGrayAlpha(raw);
    }
    throw error;
  }
}

async function jpegHasAlpha(raw) {
  try {
    const bitmap = await createImageBitmap(new Blob([raw], { type: "image/jpeg" }));
    const w = Math.min(32, bitmap.width);
    const h = Math.min(32, bitmap.height);
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const pixels = ctx.getImageData(0, 0, w, h).data;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) return true;
    return false;
  } catch (e) {
    return false;
  }
}

async function encodeJpeg(bitmap, quality, background, maxWidth) {
  const scale = maxWidth && bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  // Canvas allocation or JPEG encoding failing for size reasons is a confirmed
  // encoding size limit: the UI suggests a smaller output only for this code.
  let canvas;
  try {
    canvas = new OffscreenCanvas(w, h);
  } catch (e) {
    throw new Error("encode-size " + w + "x" + h + " canvas: " + String(e && e.message || e || ""));
  }
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("encode-size " + w + "x" + h + " context");
  ctx.fillStyle = background && /^#[0-9a-fA-F]{6}$/.test(background) ? background : "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  let blob;
  try {
    blob = await canvas.convertToBlob({ type: "image/jpeg", quality: Math.min(1, Math.max(0.4, (quality || 85) / 100)) });
  } catch (e) {
    throw new Error("encode-size " + w + "x" + h + " encode: " + String(e && e.message || e || ""));
  }
  return new Uint8Array(await blob.arrayBuffer());
}

self.onmessage = async (event) => {
  const data = event.data || {};
  const id = data.id;
  try {
    const source = data.file || (data.bytes ? new Blob([data.bytes], { type: data.type || "application/octet-stream" }) : null);
    if (!source || typeof source.arrayBuffer !== "function") {
      self.postMessage({ id, error: "damaged" });
      return;
    }
    const raw = new Uint8Array(await source.arrayBuffer());
    if (!raw.length) {
      self.postMessage({ id, error: "damaged" });
      return;
    }
    const mode = data.mode === "baseline" ? "baseline" : "progressive";
    const resize = Number(data.resize || data.width || 0) || 0;
    const quality = Number(data.quality || 0) || 0;
    const type = String(data.type || source.type || "");
    const isJpeg = type === "image/jpeg" || (raw[0] === 0xff && raw[1] === 0xd8);
    const inputMarker = isJpeg ? readJpeg(raw).marker : "";
    const wanted = mode === "baseline" ? "SOF0" : "SOF2";
    const background = data.background && data.background !== "#ffffff" ? data.background : "";
    const already = isJpeg && inputMarker === wanted && !resize && !quality && !data.recode && !background;
    const coefficient = isJpeg && !resize && !quality && !data.recode && (!background || !(await jpegHasAlpha(raw)));

    let out;
    let path;
    if (already) {
      out = raw;
      path = "unchanged";
    } else if (coefficient) {
      const mod = await loadEngine();
      try {
        out = runTran(mod, raw, mode);
        path = "coefficient";
      } catch (e) {
        // A file the browser displays fine but jpegtran refuses (restart-marker
        // quirks, lossless SOF3, mildly broken-but-decodable streams) is not
        // damaged input: fall through to the pixel recode path and still
        // deliver a result instead of calling the file corrupt.
        const bitmap = await decodeImage(new Blob([raw], { type: type || "image/jpeg" }), raw);
        const encoded = await encodeJpeg(bitmap, quality || 85, background, resize);
        bitmap.close?.();
        out = runTran(mod, encoded, mode);
        path = "recode";
      }
    } else {
      const bitmap = await decodeImage(new Blob([raw], { type: type || "image/jpeg" }), raw);
      const encoded = await encodeJpeg(bitmap, quality || 85, background, resize);
      bitmap.close?.();
      const mod = await loadEngine();
      try {
        out = runTran(mod, encoded, mode);
      } catch (e) {
        // Our own canvas bytes are clean baseline JPEG; when the final scan-mode
        // pass fails but baseline is what was asked, the encode is the answer.
        if (wanted !== "SOF0") throw e;
        out = encoded;
      }
      path = "recode";
    }
    const dims = readJpeg(out);
    const marker = dims.marker;
    if (marker !== wanted) {
      self.postMessage({ id, error: "unconfirmed" });
      return;
    }
    const copy = out.slice ? out.slice() : new Uint8Array(out);
    self.postMessage({ id, ok: true, marker, width: dims.width, height: dims.height, bytes: copy.buffer, path, inBytes: raw.length }, [copy.buffer]);
  } catch (err) {
    const message = String(err && err.message || err || "");
    // A codec that could not load and a confirmed encoding size limit get their
    // own codes; only a genuine decode failure calls a file unreadable, and any
    // other failure is damaged input.
    if (/^engine-load/.test(message)) {
      self.postMessage({ id, error: "engine-load", detail: message.slice(0, 400) });
    } else if (/^encode-size/.test(message)) {
      self.postMessage({ id, error: "encode-size", detail: message.slice(0, 400) });
    } else if (/OffscreenCanvas|DecompressionStream|WebAssembly|not defined/i.test(message)) {
      // A missing browser API or an allocation failure is a device or browser
      // problem (retryable), never a damaged input file.
      self.postMessage({ id, error: "engine-load", detail: message.slice(0, 400) });
    } else {
      const unreadable = /decode|Image|format|not supported/i.test(message);
      self.postMessage({ id, error: unreadable ? "unreadable" : "damaged", detail: message.slice(0, 400) });
    }
  }
};
