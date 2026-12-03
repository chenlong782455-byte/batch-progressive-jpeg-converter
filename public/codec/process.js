/* In-browser JPEG scan-mode worker.
   Message (from the page): { id, file?, bytes?, name, type, mode, quality, resize, background, recode }
   file is a File/Blob when the page can transfer one; bytes is an ArrayBuffer fallback.
   resize is the maximum width in pixels (the page's "width" control). recode forces a pixel re-encode.
   Reply: { id, ok, marker, width, height, bytes, path } or { id, error }.
   path is "coefficient" | "recode" | "unchanged". Marker is read from the bytes that are returned. */
importScripts("./jpegtran.js");

function markerOf(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < u.length - 3; i++) {
    if (u[i] !== 0xff) continue;
    const m = u[i + 1];
    if (m === 0xc0) return "SOF0";
    if (m === 0xc2) return "SOF2";
    if (m >= 0xc1 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return "SOF?";
  }
  return "";
}

function dimsOf(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < u.length - 8; i++) {
    if (u[i] !== 0xff) continue;
    const m = u[i + 1];
    if (m === 0xc0 || m === 0xc2) {
      return { height: (u[i + 5] << 8) | u[i + 6], width: (u[i + 7] << 8) | u[i + 8] };
    }
  }
  return { width: 0, height: 0 };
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

async function decodeImage(blob) {
  const bmp = await createImageBitmap(blob);
  return bmp;
}

async function encodeJpeg(bitmap, quality, background, maxWidth) {
  const scale = maxWidth && bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.fillStyle = background && /^#[0-9a-fA-F]{6}$/.test(background) ? background : "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: Math.min(1, Math.max(0.4, (quality || 85) / 100)) });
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
    const inputMarker = isJpeg ? markerOf(raw) : "";
    const wanted = mode === "baseline" ? "SOF0" : "SOF2";
    const already = isJpeg && inputMarker === wanted && !resize && !quality && !data.recode && !data.background;

    let out;
    let path;
    if (already) {
      out = raw;
      path = "unchanged";
    } else if (isJpeg && !resize && !quality && !data.recode && !data.background) {
      const mod = await loadJpegtran();
      out = runTran(mod, raw, mode);
      path = "coefficient";
    } else {
      const bitmap = await decodeImage(new Blob([raw], { type: type || "image/jpeg" }));
      const encoded = await encodeJpeg(bitmap, quality || 85, data.background, resize);
      bitmap.close?.();
      const mod = await loadJpegtran();
      out = runTran(mod, encoded, mode);
      path = "recode";
    }
    const marker = markerOf(out);
    if (marker !== wanted) {
      self.postMessage({ id, error: "unconfirmed" });
      return;
    }
    const dims = dimsOf(out);
    const copy = out.slice ? out.slice() : new Uint8Array(out);
    self.postMessage({ id, ok: true, marker, width: dims.width, height: dims.height, bytes: copy.buffer, path, inBytes: raw.length }, [copy.buffer]);
  } catch (err) {
    const message = String(err && err.message || err || "");
    const unreadable = /decode|Image|format|not supported/i.test(message);
    self.postMessage({ id, error: unreadable ? "unreadable" : "damaged" });
  }
};
