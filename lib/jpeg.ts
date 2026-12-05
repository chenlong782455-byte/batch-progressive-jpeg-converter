/**
 * In-browser JPEG scan reader and baseline/progressive encoder.
 * Markers are read from delivered bytes only. Encode is a re-quantization,
 * not a lossless coefficient rearrange.
 */
export type ScanKind = "baseline" | "progressive" | "other" | "none";

export type MarkerRead = {
  kind: ScanKind;
  marker: "SOF0" | "SOF2" | null;
  width: number;
  height: number;
};

const ZIG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];

const STD_LUMA_Q = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
];
const STD_CHROMA_Q = [
  17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
];

const DC_LUMA_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_LUMA_VAL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const DC_CHROMA_BITS = [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
const DC_CHROMA_VAL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const AC_LUMA_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125];
const AC_LUMA_VAL = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08,
  0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
  0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59,
  0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
  0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6,
  0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
  0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa,
];
const AC_CHROMA_BITS = [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119];
const AC_CHROMA_VAL = [
  0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71, 0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91,
  0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0, 0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
  0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58,
  0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
  0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4,
  0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
  0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa,
];

type Huff = { bits: number[]; vals: number[]; codes: Map<number, { code: number; len: number }> };

function buildHuff(bits: number[], vals: number[]): Huff {
  const codes = new Map<number, { code: number; len: number }>();
  let code = 0;
  let k = 0;
  for (let len = 1; len <= 16; len++) {
    for (let i = 0; i < bits[len - 1]; i++) {
      codes.set(vals[k], { code, len });
      code++;
      k++;
    }
    code <<= 1;
  }
  return { bits, vals, codes };
}

const HUFF = {
  dcL: buildHuff(DC_LUMA_BITS, DC_LUMA_VAL),
  dcC: buildHuff(DC_CHROMA_BITS, DC_CHROMA_VAL),
  acL: buildHuff(AC_LUMA_BITS, AC_LUMA_VAL),
  acC: buildHuff(AC_CHROMA_BITS, AC_CHROMA_VAL),
};

class BitWriter {
  bytes: number[] = [];
  acc = 0;
  n = 0;
  write(code: number, len: number) {
    this.acc = (this.acc << len) | code;
    this.n += len;
    while (this.n >= 8) {
      this.n -= 8;
      const b = (this.acc >> this.n) & 0xff;
      this.bytes.push(b);
      if (b === 0xff) this.bytes.push(0);
    }
  }
  flush() {
    if (this.n > 0) {
      const b = (this.acc << (8 - this.n)) & 0xff;
      this.bytes.push(b);
      if (b === 0xff) this.bytes.push(0);
      this.n = 0;
      this.acc = 0;
    }
  }
}

function scaleQ(std: number[], quality: number): number[] {
  const q = Math.max(1, Math.min(100, quality));
  const s = q < 50 ? Math.floor(5000 / q) : 200 - q * 2;
  return std.map((v) => Math.max(1, Math.min(255, Math.floor((v * s + 50) / 100))));
}

const COS = Array.from({ length: 8 }, (_, u) => Array.from({ length: 8 }, (_, x) => Math.cos(((2 * x + 1) * u * Math.PI) / 16)));

function fdct(block: Float64Array, q: number[], out: Int16Array) {
  const tmp = new Float64Array(64);
  for (let u = 0; u < 8; u++) {
    const cu = u === 0 ? 1 / Math.sqrt(2) : 1;
    for (let v = 0; v < 8; v++) {
      let s = 0;
      for (let x = 0; x < 8; x++) s += block[v * 8 + x] * COS[u][x];
      tmp[v * 8 + u] = s * cu;
    }
  }
  for (let u = 0; u < 8; u++) {
    const cu = u === 0 ? 1 / Math.sqrt(2) : 1;
    for (let v = 0; v < 8; v++) {
      const cv = v === 0 ? 1 / Math.sqrt(2) : 1;
      let s = 0;
      for (let y = 0; y < 8; y++) s += tmp[y * 8 + u] * COS[v][y];
      const f = 0.25 * s * cu * cv;
      const qi = q[ZIG[v * 8 + u]];
      out[ZIG[v * 8 + u]] = Math.round(f / qi);
    }
  }
}

export function readScan(bytes: Uint8Array): MarkerRead {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return { kind: "none", marker: null, width: 0, height: 0 };
  }
  let i = 2;
  while (i + 3 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++;
      continue;
    }
    while (i < bytes.length && bytes[i] === 0xff) i++;
    if (i >= bytes.length) break;
    const marker = bytes[i++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (i + 1 >= bytes.length) break;
    const len = (bytes[i] << 8) | bytes[i + 1];
    if (len < 2 || i + len > bytes.length) break;
    if (marker === 0xc0 || marker === 0xc2) {
      const height = (bytes[i + 3] << 8) | bytes[i + 4];
      const width = (bytes[i + 5] << 8) | bytes[i + 6];
      return {
        kind: marker === 0xc0 ? "baseline" : "progressive",
        marker: marker === 0xc0 ? "SOF0" : "SOF2",
        width,
        height,
      };
    }
    i += len;
  }
  return { kind: "other", marker: null, width: 0, height: 0 };
}

function writeHuff(out: number[], h: Huff) {
  out.push(...h.bits);
  out.push(...h.vals);
}

function emitBlock(w: BitWriter, coef: Int16Array, prevDc: number, dc: Huff, ac: Huff, ss: number, se: number, ah: number, al: number): number {
  const shift = (v: number) => v >> al;
  if (ss === 0) {
    const dcVal = shift(coef[0]);
    const diff = dcVal - prevDc;
    const mag = Math.abs(diff);
    let size = 0;
    let t = mag;
    while (t) {
      size++;
      t >>= 1;
    }
    const dcCode = dc.codes.get(size);
    if (!dcCode) throw new Error("dc");
    w.write(dcCode.code, dcCode.len);
    if (size) {
      const bits = diff < 0 ? mag ^ ((1 << size) - 1) : mag;
      w.write(bits, size);
    }
    prevDc = dcVal;
    if (se === 0) return prevDc;
  }
  const start = Math.max(ss, 1);
  let run = 0;
  for (let k = start; k <= se; k++) {
    const v = shift(coef[k]);
    if (v === 0) {
      run++;
      continue;
    }
    while (run >= 16) {
      const z = ac.codes.get(0xf0);
      if (!z) throw new Error("zrl");
      w.write(z.code, z.len);
      run -= 16;
    }
    const mag = Math.abs(v);
    let size = 0;
    let t = mag;
    while (t) {
      size++;
      t >>= 1;
    }
    const rs = (run << 4) | size;
    const code = ac.codes.get(rs);
    if (!code) throw new Error("ac");
    w.write(code.code, code.len);
    const bits = v < 0 ? mag ^ ((1 << size) - 1) : mag;
    w.write(bits, size);
    run = 0;
  }
  if (run > 0 || start > se) {
    const eob = ac.codes.get(0x00);
    if (!eob) throw new Error("eob");
    w.write(eob.code, eob.len);
  }
  return prevDc;
}

export type EncodeOpts = {
  quality: number;
  progressive: boolean;
  background: string;
};

export function encodeJpeg(image: ImageData, opts: EncodeOpts): Uint8Array {
  const { width, height, data } = image;
  const bg = parseHex(opts.background);
  const qY = scaleQ(STD_LUMA_Q, opts.quality);
  const qC = scaleQ(STD_CHROMA_Q, opts.quality);
  const bw = Math.ceil(width / 8);
  const bh = Math.ceil(height / 8);
  const blocksY: Int16Array[] = [];
  const blocksCb: Int16Array[] = [];
  const blocksCr: Int16Array[] = [];
  const spatial = new Float64Array(64);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const yb = new Int16Array(64);
      const cb = new Int16Array(64);
      const cr = new Int16Array(64);
      for (let c = 0; c < 3; c++) {
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++) {
            const px = Math.min(width - 1, bx * 8 + x);
            const py = Math.min(height - 1, by * 8 + y);
            const i = (py * width + px) * 4;
            const a = data[i + 3] / 255;
            const r = data[i] * a + bg[0] * (1 - a);
            const g = data[i + 1] * a + bg[1] * (1 - a);
            const b = data[i + 2] * a + bg[2] * (1 - a);
            let sample: number;
            if (c === 0) sample = 0.299 * r + 0.587 * g + 0.114 * b - 128;
            else if (c === 1) sample = -0.168736 * r - 0.331264 * g + 0.5 * b;
            else sample = 0.5 * r - 0.418688 * g - 0.081312 * b;
            spatial[y * 8 + x] = sample;
          }
        }
        fdct(spatial, c === 0 ? qY : qC, c === 0 ? yb : c === 1 ? cb : cr);
      }
      blocksY.push(yb);
      blocksCb.push(cb);
      blocksCr.push(cr);
    }
  }
  const out: number[] = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  // DQT
  out.push(0xff, 0xdb, 0x00, 0x84, 0x00, ...qY, 0x01, ...qC);
  // SOF
  const sof = opts.progressive ? 0xc2 : 0xc0;
  out.push(0xff, sof, 0x00, 0x11, 0x08, (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff, 0x03);
  out.push(0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01);
  // DHT
  const dht: number[] = [0xff, 0xc4];
  const body: number[] = [];
  const pushTable = (cls: number, id: number, h: Huff) => {
    body.push((cls << 4) | id);
    writeHuff(body, h);
  };
  pushTable(0, 0, HUFF.dcL);
  pushTable(0, 1, HUFF.dcC);
  pushTable(1, 0, HUFF.acL);
  pushTable(1, 1, HUFF.acC);
  const dhtLen = body.length + 2;
  dht.push((dhtLen >> 8) & 0xff, dhtLen & 0xff, ...body);
  out.push(...dht);

  const scans = opts.progressive
    ? [
        { ss: 0, se: 0, ah: 0, al: 0, comp: "all" as const },
        { ss: 1, se: 5, ah: 0, al: 0, comp: "all" as const },
        { ss: 6, se: 63, ah: 0, al: 0, comp: "all" as const },
      ]
    : [{ ss: 0, se: 63, ah: 0, al: 0, comp: "all" as const }];

  for (const scan of scans) {
    out.push(0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, scan.ss, scan.se, (scan.ah << 4) | scan.al);
    const w = new BitWriter();
    let pY = 0;
    let pCb = 0;
    let pCr = 0;
    for (let n = 0; n < blocksY.length; n++) {
      pY = emitBlock(w, blocksY[n], pY, HUFF.dcL, HUFF.acL, scan.ss, scan.se, scan.ah, scan.al);
      pCb = emitBlock(w, blocksCb[n], pCb, HUFF.dcC, HUFF.acC, scan.ss, scan.se, scan.ah, scan.al);
      pCr = emitBlock(w, blocksCr[n], pCr, HUFF.dcC, HUFF.acC, scan.ss, scan.se, scan.ah, scan.al);
    }
    w.flush();
    out.push(...w.bytes);
  }
  out.push(0xff, 0xd9);
  return new Uint8Array(out);
}

function parseHex(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c ^= data[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Stored ZIP. UTF-8 names set general-purpose bit 11 on local and central headers. */
export function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  const enc = new TextEncoder();
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, f.data.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);
    locals.push(local, f.data);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length + f.data.length;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const total = offset + centralSize + 22;
  const out = new Uint8Array(total);
  let p = 0;
  for (const part of locals) {
    out.set(part, p);
    p += part.length;
  }
  for (const part of centrals) {
    out.set(part, p);
    p += part.length;
  }
  out.set(end, p);
  return out;
}

export function safeBaseName(name: string): string {
  const leaf = name.split(/[/\\]/).pop() || "image";
  const cleaned = leaf.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 180);
  return cleaned || "image";
}

export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((raw) => {
    const base = safeBaseName(raw).replace(/\.[^.]+$/, "");
    const stem = base || "image";
    const n = (seen.get(stem.toLowerCase()) ?? 0) + 1;
    seen.set(stem.toLowerCase(), n);
    return n === 1 ? `${stem}.jpg` : `${stem}-${n}.jpg`;
  });
}

let mozjpegReady: Promise<void> | null = null;

function loadMozjpeg(): Promise<void> {
  if (!mozjpegReady) {
    mozjpegReady = import("@jsquash/jpeg/encode.js").then((mod) => mod.init());
  }
  return mozjpegReady;
}

/** MozJPEG re-encode. progressive true writes SOF2; false writes SOF0. */
export async function encodeMozjpeg(image: ImageData, quality: number, progressive: boolean): Promise<Uint8Array> {
  await loadMozjpeg();
  const { default: encode } = await import("@jsquash/jpeg/encode.js");
  const buffer = await encode(image, { quality, progressive, baseline: !progressive });
  return new Uint8Array(buffer);
}

export async function encodeWithBrowser(image: ImageData, quality: number, background: string): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  const [br, bg, bb] = parseHex(background);
  ctx.fillStyle = `rgb(${br},${bg},${bb})`;
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.putImageData(image, 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: Math.max(0.01, Math.min(1, quality / 100)) });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function decodeAny(bytes: Uint8Array): Promise<{ width: number; height: number; scan: ScanKind; image: ImageData; sourceWidth: number; sourceHeight: number } | null> {
  const marker = readScan(bytes);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer]);
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) return null;
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0);
  const image = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  bitmap.close();
  return { width: image.width, height: image.height, scan: marker.kind, image, sourceWidth: image.width, sourceHeight: image.height };
}

export type ConvertResult = {
  status: "pass" | "skip" | "fail";
  bytes: Uint8Array;
  width: number;
  height: number;
  scan: ScanKind;
  delta: number;
  note: string;
  sourceWidth: number;
  sourceHeight: number;
};

export async function convertFile(
  input: Uint8Array,
  target: "progressive" | "baseline",
  quality: number,
  background: string,
  reencodeQuality: boolean,
): Promise<ConvertResult> {
  const decoded = await decodeAny(input);
  if (!decoded) {
    return { status: "fail", bytes: input, width: 0, height: 0, scan: "none", delta: 0, note: "unreadable", sourceWidth: 0, sourceHeight: 0 };
  }
  const already = decoded.scan === target;
  if (already && !reencodeQuality) {
    const verified = readScan(input);
    if (verified.kind === target) {
      return {
        status: "skip",
        bytes: input,
        width: decoded.width,
        height: decoded.height,
        scan: verified.kind,
        delta: 0,
        note: "matched",
        sourceWidth: decoded.sourceWidth,
        sourceHeight: decoded.sourceHeight,
      };
    }
  }
  const encoded = await encodeMozjpeg(decoded.image, quality, target === "progressive");
  const verified = readScan(encoded);
  if (verified.kind !== target) {
    return { status: "fail", bytes: encoded, width: decoded.width, height: decoded.height, scan: verified.kind, delta: encoded.length - input.length, note: "marker-mismatch", sourceWidth: decoded.sourceWidth, sourceHeight: decoded.sourceHeight };
  }
  return {
    status: "pass",
    bytes: encoded,
    width: verified.width || decoded.width,
    height: verified.height || decoded.height,
    scan: verified.kind,
    delta: encoded.length - input.length,
    note: "verified",
    sourceWidth: decoded.sourceWidth,
    sourceHeight: decoded.sourceHeight,
  };
}

export function uniqueName(name: string, used: Set<string>): string {
  const [one] = uniqueNames([name]);
  if (!used.has(one.toLowerCase())) return one;
  let n = 2;
  const stem = one.replace(/\\.jpg$/i, "");
  let next = `${stem}-${n}.jpg`;
  while (used.has(next.toLowerCase())) {
    n += 1;
    next = `${stem}-${n}.jpg`;
  }
  return next;
}

export function formatBytes(delta: number): string {
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  const abs = Math.abs(delta);
  if (abs < 1024) return `${sign}${abs} B`;
  const kb = abs / 1024;
  return `${sign}${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
}
