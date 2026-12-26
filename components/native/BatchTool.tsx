'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { UiStrings } from '@/lib/ui-strings';
import { track } from '@/lib/events';
import { experimentAssignments, experimentSeed, experimentVariantTag } from '@/lib/experiments';
import rawSiteConfig from '@/lib/site-config.json';
import { LimitCard } from '@/components/Paywall';
import type { PaywallOffer } from '@/components/Paywall';

type Mode = 'progressive' | 'baseline';
type PathName = 'coefficient' | 'recode' | 'unchanged';
type ItemState = 'queued' | 'reading' | 'done' | 'failed' | 'preview-failed';

type Item = {
  id: string;
  file: File;
  name: string;
  type: string;
  preview: string;
  previewFailed: boolean;
  state: ItemState;
  marker?: string;
  width?: number;
  height?: number;
  path?: PathName;
  delta?: number;
  outUrl?: string;
  outName?: string;
  outBlob?: Blob;
  error?: string;
  /** True when the failure cannot succeed on retry (unreadable, unsupported, damaged, encode-size). */
  permanent?: boolean;
};

const EXAMPLE = {
  href: '/images/golden-gate-bridge.jpg',
  name: 'The Golden Gate Bridge San Francisco United States.jpeg',
  type: 'image/jpeg',
};

// The Workspace upgrade the free tier is shown at its limits. Sales are open: the button leads with
// the entry offer's words ("Get Workspace — $4/month") and carries the monthly checkout link; the
// annual plan stays a beside-comparison line on the offer's terms row.
const WORKSPACE_OFFER: PaywallOffer = {
  id: 'workspace',
  tierId: 'workspace',
  button: 'Get Workspace — $4/month',
  terms: 'annual: $39/yr · save $9',
  href: '/api/pay/checkout?plan=workspace',
};

// The paywall events' variant tag: the conversion block's live tests for this
// browser (lib/experiments.ts). The conversion agent registers split tests in
// lib/site-config.json "conversion"; while the block is absent the tag is "".
const conversionBlock: unknown = (rawSiteConfig as unknown as Record<string, unknown>).conversion;
function helperVariant(): string {
  try {
    return experimentVariantTag(experimentAssignments(conversionBlock, experimentSeed(null)));
  } catch { return ''; }
}

let seq = 0;
function nextId() {
  seq += 1;
  return `f${seq}`;
}

function outName(name: string, taken: Set<string>) {
  const base = name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}._ -]+/gu, '').trim() || 'image';
  let candidate = `${base}.jpg`;
  let n = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `${base}-${n}.jpg`;
    n += 1;
  }
  taken.add(candidate.toLowerCase());
  return candidate;
}

function crc32(bytes: Uint8Array) {
  let c = ~0;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function zipStore(files: { name: string; bytes: Uint8Array }[]) {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const nameBytes = new TextEncoder().encode(file.name);
    const crc = crc32(file.bytes);
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer, local.byteOffset, local.byteLength);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    // APPNOTE bit 11: the name and comment are UTF-8. Both headers must set it
    // or a normal unzip reads the UTF-8 bytes as CP437 (mojibake).
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, file.bytes.length, true);
    lv.setUint32(22, file.bytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    locals.push(local, file.bytes);
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer, central.byteOffset, central.byteLength);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, file.bytes.length, true);
    cv.setUint32(24, file.bytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centrals.push(central);
    offset += local.length + file.bytes.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer, end.byteOffset, end.byteLength);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, end];
  const blobParts = parts.map((part) => new Uint8Array(part));
  return new Blob(blobParts, { type: 'application/zip' });
}

export function BatchTool({ t, defaultMode = 'progressive' }: { t: UiStrings; defaultMode?: Mode }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const toolRef = useRef<HTMLElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [open, setOpen] = useState(false);
  const [quality, setQuality] = useState('');
  const [width, setWidth] = useState('');
  const [background, setBackground] = useState('#ffffff');
  const [error, setError] = useState('');
  const [variant, setVariant] = useState('');
  const [phase, setPhase] = useState<'idle' | 'processing' | 'result'>('idle');
  // The variant tag reads localStorage's experiment seed, so it is set after
  // mount: the server render and the first client render stay identical.
  useEffect(() => { setVariant(helperVariant()); }, []);
  const [doneCount, setDoneCount] = useState(0);
  // The job the progress bar and counter describe: the whole queue on a batch run,
  // only the retried rows during a retry.
  const [jobTotal, setJobTotal] = useState(0);
  const [zipUrl, setZipUrl] = useState('');
  const [zipPartial, setZipPartial] = useState(false);
  const [zipFiles, setZipFiles] = useState(0);
  const stopRef = useRef(false);
  const [limitReason, setLimitReason] = useState<'presets_limit' | 'delivery_limit' | null>(null);
  const [presetNote, setPresetNote] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  // A second click on the same download within two seconds is an impatient double
  // click, not a second export: the export itself is counted once, but every click
  // still shows where the copy went, so a rapid run of clicks never reads as dead.
  const lastDownloadRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const [downloadNote, setDownloadNote] = useState('');
  function downloadGuard(key: string, note: string, onFirst: () => void) {
    const now = Date.now();
    const last = lastDownloadRef.current;
    const repeat = last.key === key && now - last.at < 2000;
    lastDownloadRef.current = { key, at: now };
    if (!repeat) onFirst();
    setDownloadNote(note);
  }
  // Mirror of the queue for async handlers: a batch-level failure reads the rows that are
  // verified right now, without a stale closure.
  const itemsRef = useRef<Item[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    let seen = 0;
    const read = () => {
      const files = Array.from(input.files ?? []);
      if (files.length === seen) return;
      seen = files.length;
      addFiles(files);
    };
    input.addEventListener('input', read);
    input.addEventListener('change', read);
    return () => {
      input.removeEventListener('input', read);
      input.removeEventListener('change', read);
    };
  }, []);

  useEffect(() => () => {
    workerRef.current?.terminate();
    items.forEach((item) => {
      if (item.preview) URL.revokeObjectURL(item.preview);
      if (item.outUrl) URL.revokeObjectURL(item.outUrl);
    });
    if (zipUrl) URL.revokeObjectURL(zipUrl);
  }, []);

  // While a job runs, warn before a refresh or close: the running queue would be
  // lost. The cleanup runs when the phase changes (the job ended) and on unmount,
  // so the listener never outlives the job.
  useEffect(() => {
    if (phase !== 'processing') return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [phase]);

  function worker() {
    if (!workerRef.current) {
      // A Worker constructor that fails (script blocked, no worker support) is an
      // engine problem, not a damaged file: the caller reports engine-load.
      try {
        workerRef.current = new Worker('/codec/process.js');
      } catch (err) {
        throw new Error('engine-load worker: ' + String(err instanceof Error ? err.message : err));
      }
    }
    return workerRef.current;
  }

  function addFiles(list: File[]) {
    const images = list.filter((file) => /image\/(jpeg|png|webp)/.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name));
    const rejected = list.filter((file) => !images.includes(file));
    if (rejected.length) setError(`${rejected.map((file) => file.name || 'file').join(', ')}: ${t.unsupported}`);
    if (!images.length) return;
    const next = images.map((file) => {
      const item: Item = {
        id: nextId(),
        file,
        name: file.name || 'image',
        type: file.type || 'application/octet-stream',
        preview: '',
        previewFailed: false,
        state: 'queued',
      };
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => setItems((cur) => cur.map((row) => row.id === item.id ? { ...row, preview: url } : row));
      img.onerror = () => setItems((cur) => cur.map((row) => row.id === item.id ? { ...row, previewFailed: true, state: row.state === 'queued' ? 'preview-failed' : row.state } : row));
      img.src = url;
      return item;
    });
    setItems((cur) => [...cur, ...next]);
    setPhase('idle');
    if (!rejected.length) setError('');
  }

  async function loadExample() {
    setError('');
    try {
      const res = await fetch(EXAMPLE.href);
      if (!res.ok) throw new Error('missing');
      const buf = await res.arrayBuffer();
      const head = new Uint8Array(buf.slice(0, 3));
      const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!jpeg) throw new Error('not-image');
      const file = new File([buf], EXAMPLE.name, { type: 'image/jpeg' });
      addFiles([file]);
    } catch {
      setError(t.exampleMissing);
    }
  }

  function onPaste(event: React.ClipboardEvent) {
    const files = Array.from(event.clipboardData?.files ?? []);
    if (files.length) {
      event.preventDefault();
      addFiles(files);
    }
  }

  function invalidateResults() {
    setItems((current) => current.map((item) => {
      if (item.outUrl) URL.revokeObjectURL(item.outUrl);
      return { ...item, state: 'queued' as const, outUrl: undefined, outName: undefined, outBlob: undefined, marker: undefined, width: undefined, height: undefined, path: undefined, delta: undefined, error: undefined };
    }));
    if (zipUrl) URL.revokeObjectURL(zipUrl);
    setZipUrl('');
    setZipPartial(false);
    setZipFiles(0);
    setError('');
    setPhase('idle');
  }

  const qualityValue = quality.trim() === '' ? 0 : Number(quality);
  const widthValue = width.trim() === '' ? 0 : Number(width);
  const qualityBad = quality.trim() !== '' && (!Number.isInteger(qualityValue) || qualityValue < 1 || qualityValue > 100);
  const widthBad = width.trim() !== '' && (!Number.isInteger(widthValue) || widthValue < 1);
  const ready = items.filter((item) => item.state === 'queued' || item.state === 'preview-failed');
  const canStart = ready.length > 0 && !qualityBad && !widthBad && phase !== 'processing';

  const summary = useMemo(() => {
    const ok = items.filter((item) => item.state === 'done').length;
    const failed = items.filter((item) => item.state === 'failed').length;
    return { ok, failed, total: items.length };
  }, [items]);

  async function convertOne(item: Item, liveMode = mode, qualityNumber = qualityValue, widthNumber = widthValue, liveBackground = background) {
    const current = worker();
    const bytes = await item.file.arrayBuffer();
    return new Promise<{ marker: string; width: number; height: number; bytes: ArrayBuffer; path: PathName }>((resolve, reject) => {
      // A worker that dies without answering (uncaught error after a script or
      // WASM load failure) must still settle this promise: a frozen wait is
      // worse than a failure. The dead worker is dropped so the next run builds
      // a fresh one, and the failure is reported as an engine problem.
      let settled = false;
      const cleanup = () => {
        current.removeEventListener('message', onMessage);
        current.removeEventListener('error', onError);
      };
      const onMessage = (event: MessageEvent) => {
        if (settled || event.data?.id !== item.id) return;
        settled = true;
        cleanup();
        if (event.data.error) reject(new Error(event.data.error));
        else resolve(event.data);
      };
      const onError = (event: ErrorEvent) => {
        if (settled) return;
        settled = true;
        cleanup();
        try { current.terminate(); } catch {}
        workerRef.current = null;
        reject(new Error('engine-load worker: ' + (event.message || 'the conversion worker failed')));
      };
      current.addEventListener('message', onMessage);
      current.addEventListener('error', onError);
      current.postMessage({
        id: item.id,
        bytes,
        name: item.name,
        type: item.type,
        mode: liveMode,
        quality: qualityNumber || undefined,
        resize: widthNumber || undefined,
        width: widthNumber || undefined,
        background: liveBackground === '#ffffff' ? undefined : liveBackground,
      }, [bytes]);
    });
  }

  function readLiveSettings() {
    const root = toolRef.current;
    const selected = root?.querySelector<HTMLSelectElement>('select[name="mode"]')?.value;
    const liveMode: Mode = selected === 'baseline' ? 'baseline' : 'progressive';
    const liveQuality = root?.querySelector<HTMLInputElement>('input[name="quality"]')?.value ?? quality;
    const liveWidth = root?.querySelector<HTMLInputElement>('input[name="width"]')?.value ?? width;
    const liveBackground = root?.querySelector<HTMLSelectElement>('select[name="background"]')?.value ?? background;
    const qualityNumber = liveQuality.trim() === '' ? 0 : Number(liveQuality);
    const widthNumber = liveWidth.trim() === '' ? 0 : Number(liveWidth);
    return { liveMode, qualityNumber, widthNumber, liveBackground };
  }

  function takenOutNames(rows: Item[]) {
    const taken = new Set<string>();
    for (const row of rows) if (row.state === 'done' && row.outName) taken.add(row.outName.toLowerCase());
    return taken;
  }

  function failureMessage(code: string) {
    if (code === 'engine-load' || /^engine-load/.test(code)) return t.engineLoad;
    if (code === 'encode-size' || /^encode-size/.test(code)) return t.encodeSize;
    return code === 'unreadable' ? t.unreadable : code === 'unconfirmed' ? t.unconfirmed : code === 'unsupported' ? t.unsupported : t.damaged;
  }

  // Transient failures worth one automatic retry: the encode ran but the output's
  // start-of-frame did not confirm the requested mode ('unconfirmed'), or the
  // worker's codec died mid-run (a "jpegtran exit"-style message). A retry with
  // the same settings recovers both; anything else (unreadable, unsupported,
  // damaged) would fail the same way twice, so it is not retried.
  function isTransient(code: string) {
    return code === 'unconfirmed' || /exit/i.test(code);
  }

  // A failure no retry can fix: the source is unreadable, unsupported or damaged, or the
  // image exceeds the encoder's size limit. Such rows get a replace hint, not a retry button.
  function isPermanent(code: string) {
    const message = failureMessage(code);
    return message === t.unreadable || message === t.unsupported || message === t.damaged || message === t.encodeSize;
  }

  // One file's conversion. Returns the finished row on success, or the failure
  // reason so the caller keeps it beside the file. A transient failure (the
  // encode ran but the start of frame did not confirm, or the worker's codec
  // died mid-run) is retried once with the same settings before the row is
  // marked failed; `recovered` says that retry brought the file back, so the
  // caller can log the recovery on the job's tool_job event.
  async function processOne(item: Item, liveMode: Mode, qualityNumber: number, widthNumber: number, liveBackground: string, taken: Set<string>): Promise<{ next?: Item; message?: string; permanent?: boolean; recovered?: boolean }> {
    setItems((cur) => cur.map((row) => row.id === item.id ? { ...row, state: 'reading', error: undefined } : row));
    let recovered = false;
    for (let attempt = 0; ; attempt += 1) {
      try {
        const result = await convertOne(item, liveMode, qualityNumber, widthNumber, liveBackground);
        const marker = result.marker;
        const outBytes = new Uint8Array(result.bytes);
        const confirmed = marker === (liveMode === 'baseline' ? 'SOF0' : 'SOF2');
        if (!confirmed) throw new Error('unconfirmed');
        const blob = new Blob([new Uint8Array(outBytes)], { type: 'image/jpeg' });
        const name = outName(item.name, taken);
        const url = URL.createObjectURL(blob);
        return { next: {
          ...item,
          state: 'done',
          marker,
          width: result.width,
          height: result.height,
          path: result.path,
          delta: outBytes.byteLength - item.file.size,
          outUrl: url,
          outName: name,
          outBlob: blob,
          error: undefined,
        }, recovered: recovered || undefined };
      } catch (err) {
        const code = String(err instanceof Error ? err.message : err);
        track('task_error', { code, mode: liveMode });
        if (attempt === 0 && isTransient(code)) {
          recovered = true;
          continue;
        }
        return { message: failureMessage(code), permanent: isPermanent(code) };
      }
    }
  }

  // Rebuild the batch ZIP from every verified row, so a retry that succeeds joins the download.
  // The previous ZIP stays downloadable until the new one is packed: a failed rebuild throws and
  // keeps the files, the settings and the last verified result exactly as they were.
  async function rebuildZip(rows: Item[], total: number) {
    const previous = zipUrl;
    if (!rows.length) {
      if (previous) URL.revokeObjectURL(previous);
      setZipUrl('');
      setZipPartial(false);
      setZipFiles(0);
      return;
    }
    const packed = await Promise.all(rows.map(async (item) => ({
      name: item.outName || 'image.jpg',
      bytes: new Uint8Array(await item.outBlob!.arrayBuffer()),
    })));
    const blob = zipStore(packed);
    const url = URL.createObjectURL(blob);
    setZipUrl(url);
    setZipFiles(packed.length);
    setZipPartial(packed.length < total);
    if (previous && previous !== url) URL.revokeObjectURL(previous);
  }

  function beginJob(total: number) {
    stopRef.current = false;
    setPhase('processing');
    setDoneCount(0);
    setJobTotal(total);
    setError('');
  }

  async function start() {
    if (!canStart) return;
    const { liveMode, qualityNumber, widthNumber, liveBackground } = readLiveSettings();
    if (liveMode !== mode) setMode(liveMode);
    const queue = items.filter((item) => item.state === 'queued' || item.state === 'preview-failed' || item.state === 'failed');
    beginJob(queue.length);
    setLimitReason(null);
    // The previous ZIP stays downloadable while this run works; it is replaced
    // only when the new one is packed, so a failed run keeps the last result.
    track('tool_start', { files: queue.length, mode: liveMode });
    const taken = takenOutNames(items);
    const finished: Item[] = [];
    let completed = 0;
    let recovered = 0;
    // One unexpected rejection (a file that cannot be read from disk, a worker
    // that dies) stops the batch with a visible error: the files, the settings
    // and the verified results are kept, and failed rows can be retried here.
    try {
      for (const item of queue) {
        if (stopRef.current) break;
        const result = await processOne(item, liveMode, qualityNumber, widthNumber, liveBackground, taken);
        if (result.next) {
          finished.push(result.next);
          setItems((cur) => cur.map((row) => row.id === item.id ? result.next! : row));
          if (result.recovered) recovered += 1;
        } else {
          setItems((cur) => cur.map((row) => row.id === item.id ? { ...row, state: 'failed', error: result.message, permanent: result.permanent || undefined } : row));
        }
        completed += 1;
        setDoneCount(completed);
      }
      // Await every export before reporting success; a ZIP that fails to pack is
      // a visible error and leaves each verified row's own download intact.
      await rebuildZip(items.filter((row) => row.state === 'done').concat(finished), items.length);
    } catch {
      setError(t.batchStopped);
    }
    setPhase('result');
    track('tool_job', { ok: finished.length, failed: queue.length - finished.length, mode: liveMode, ...(recovered ? { recovered } : {}) });
    // The selling funnel's "result" step: a job that finished with at least one verified output.
    if (finished.length) track('result', { ok: finished.length, failed: queue.length - finished.length, mode: liveMode });
  }

  // Retry one failed file. Success turns it done and rejoins the batch ZIP; failure keeps its reason.
  async function retryOne(item: Item) {
    if (phase === 'processing') return;
    const { liveMode, qualityNumber, widthNumber, liveBackground } = readLiveSettings();
    beginJob(1);
    try {
      const result = await processOne(item, liveMode, qualityNumber, widthNumber, liveBackground, takenOutNames(items));
      const doneRows = items.filter((row) => row.state === 'done');
      if (result.next) {
        doneRows.push(result.next);
        setItems((cur) => cur.map((row) => row.id === item.id ? result.next! : row));
      } else {
        setItems((cur) => cur.map((row) => row.id === item.id ? { ...row, state: 'failed', error: result.message, permanent: result.permanent || undefined } : row));
      }
      setDoneCount(1);
      await rebuildZip(doneRows, items.length);
      setPhase('result');
      track('tool_job', { ok: result.next ? 1 : 0, failed: result.next ? 0 : 1, mode: liveMode, retry: 'one', ...(result.recovered ? { recovered: 1 } : {}) });
    } catch {
      // The retry fails without losing the queue or the verified results.
      setError(t.batchStopped);
      setPhase('result');
    }
  }

  // Retry only the failed rows. Verified rows keep their downloads; the ZIP is rebuilt from all of them.
  async function retryFailed() {
    if (phase === 'processing') return;
    const { liveMode, qualityNumber, widthNumber, liveBackground } = readLiveSettings();
    const queue = items.filter((item) => item.state === 'failed');
    if (!queue.length) return;
    beginJob(queue.length);
    track('tool_start', { files: queue.length, mode: liveMode, retry: 'failed' });
    const taken = takenOutNames(items);
    const finished: Item[] = [];
    let completed = 0;
    let recovered = 0;
    try {
      for (const item of queue) {
        if (stopRef.current) break;
        const result = await processOne(item, liveMode, qualityNumber, widthNumber, liveBackground, taken);
        if (result.next) {
          finished.push(result.next);
          setItems((cur) => cur.map((row) => row.id === item.id ? result.next! : row));
          if (result.recovered) recovered += 1;
        } else {
          setItems((cur) => cur.map((row) => row.id === item.id ? { ...row, state: 'failed', error: result.message, permanent: result.permanent || undefined } : row));
        }
        completed += 1;
        setDoneCount(completed);
      }
      await rebuildZip(items.filter((row) => row.state === 'done').concat(finished), items.length);
    } catch {
      // Failed retries keep the verified rows and their downloads untouched.
      setError(t.batchStopped);
    }
    setPhase('result');
    track('tool_job', { ok: finished.length, failed: queue.length - finished.length, mode: liveMode, retry: 'failed', ...(recovered ? { recovered } : {}) });
  }

  function clearQueue() {
    items.forEach((item) => {
      if (item.preview) URL.revokeObjectURL(item.preview);
      if (item.outUrl) URL.revokeObjectURL(item.outUrl);
    });
    if (zipUrl) URL.revokeObjectURL(zipUrl);
    setItems([]);
    setZipUrl('');
    setPhase('idle');
  }

  // Save the current settings as a preset. The free plan saves none, so a gate response shows the
  // Workspace upgrade card (and its paywall_shown event); a success notes it in place.
  async function savePreset() {
    setPresetNote('');
    setLimitReason(null);
    setError('');
    try {
      const res = await fetch('/api/workspace/presets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: t.presetName, settings: { mode, quality, width, background } }),
      });
      if (res.status === 201) {
        setPresetNote(t.presetSaved);
        return;
      }
      const code = ((await res.json().catch(() => null)) as { error?: string } | null)?.error;
      if (code === 'preset_limit' || code === 'workspace_required' || code === 'sign_in_required') {
        setLimitReason('presets_limit');
        // paywall_shown is reported by the selling-funnel delegate from the LimitCard's
        // data-shipsite-paywall marks (moment "limit", offer "workspace"); never hand-coded.
        if (code === 'sign_in_required') setPresetNote(t.accountUnavailable);
        return;
      }
      setPresetNote(t.workspaceError);
    } catch {
      setPresetNote(t.workspaceError);
    }
  }

  // Save this conversion as a delivery record in the workspace; same gates as the presets.
  async function saveDelivery() {
    setDeliveryNote('');
    setLimitReason(null);
    setError('');
    try {
      const res = await fetch('/api/workspace/deliveries', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          request_id: crypto.randomUUID(),
          file_count: summary.total,
          verified_count: summary.ok,
          summary: { ok: summary.ok, failed: summary.failed, total: summary.total, mode },
        }),
      });
      if (res.status === 201) {
        setDeliveryNote(t.deliverySaved);
        return;
      }
      const code = ((await res.json().catch(() => null)) as { error?: string } | null)?.error;
      if (code === 'delivery_limit' || code === 'workspace_required' || code === 'sign_in_required') {
        setLimitReason('delivery_limit');
        if (code === 'sign_in_required') setDeliveryNote(t.accountUnavailable);
        return;
      }
      setDeliveryNote(t.workspaceError);
    } catch {
      setDeliveryNote(t.workspaceError);
    }
  }

  const label = phase === 'processing' ? t.working : canStart || phase === 'result' ? t.start : t.missing;
  const dataState = phase === 'processing' ? 'working' : phase === 'result' ? (summary.ok > 0 ? 'success' : 'error') : items.length ? 'ready' : 'empty';
  const failedRows = items.filter((item) => item.state === 'failed');
  const retryableFailed = failedRows.some((item) => !item.permanent);

  useEffect(() => {
    const surface = toolRef.current?.closest<HTMLElement>('[data-capability="batch-jpeg"][data-operation="client-image"]');
    surface?.setAttribute('data-state', dataState);
  }, [dataState]);

  return (
    <>
    <section ref={toolRef} id="tool" className="tool" data-tool="batch-jpeg" data-state={dataState} onPaste={onPaste}>
      <div className="stage">
        <div
          className="drop"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            addFiles(Array.from(event.dataTransfer.files));
          }}
        >
          <p>{t.drop}</p>
          <p className="hint">{t.emptyDelivery}</p>
          <button type="button" className="choose" onClick={() => inputRef.current?.click()}>{t.choose}</button>
          <input
            ref={inputRef}
            name="images"
            data-tool-input="images"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            aria-label={t.choose}
          />
        </div>
        <div className="side">
          <label className="mode">
            {t.mode}
            <select name="mode" data-tool-input="mode" aria-label={t.mode} value={mode} onChange={(event) => { invalidateResults(); setMode(event.target.value as Mode); }}>
              <option value="progressive">{t.progressive}</option>
              <option value="baseline">{t.baseline}</option>
            </select>
          </label>
          <button type="button" className="quiet" aria-expanded={open} aria-controls="more-options" onClick={() => setOpen((value) => !value)}>{t.more}</button>
        </div>
      </div>
      <div className="settings" id="more-options" hidden={!open}>
          <label>
            {t.quality}
            <input name="quality" id="tool-quality" data-tool-input="quality" aria-label={t.quality} inputMode="numeric" value={quality} onChange={(event) => { invalidateResults(); setQuality(event.target.value); }} placeholder="85" />
          </label>
          <label>
            {t.width}
            <input name="width" data-tool-input="width" aria-label={t.width} inputMode="numeric" value={width} onChange={(event) => { invalidateResults(); setWidth(event.target.value); }} placeholder={t.original} />
          </label>
          <label>
            {t.background}
            <select name="background" data-tool-input="background" aria-label={t.background} value={background} onChange={(event) => { invalidateResults(); setBackground(event.target.value); }}>
              <option value="#ffffff">{t.white}</option>
              <option value="#000000">{t.black}</option>
            </select>
          </label>
          <div className="preset-save">
            <button type="button" className="quiet" onClick={() => void savePreset()}>{t.savePreset}</button>
            {presetNote && <p className="hint" role="status">{presetNote}</p>}
          </div>
          <p className="hint">{t.settingsHint}</p>
        </div>
      {qualityBad && <p className="error" role="alert">{t.qualityError}</p>}
      {widthBad && <p className="error" role="alert">{t.fixWidth}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {phase === 'processing' && (
        <div className="progress" role="status">
          <strong>{t.processing}</strong>
          <p>{doneCount} / {jobTotal || ready.length || items.length}</p>
          <div className="bar" aria-hidden="true"><span style={{ width: `${Math.round((doneCount / Math.max(1, jobTotal || items.length)) * 100)}%` }} /></div>
        </div>
      )}
      {limitReason && (
        <div className="limit-wrap">
          <LimitCard
            offer={WORKSPACE_OFFER}
            title={limitReason === 'presets_limit' ? t.limitPresetsTitle : t.limitDeliveryTitle}
            limit={limitReason === 'presets_limit'
              ? { free: 0, paid: 10, unit: 'saved settings' }
              : { free: 0, paid: 100, unit: 'delivery records a month' }}
            freeLabel={t.limitFree}
            paidLabel={t.limitWorkspace}
            workaround={t.limitWorkaround}
            variant={variant}
          />
          <p className="hint"><a href="/pricing/">{t.seePlans}</a></p>
        </div>
      )}
      <div className="actions">
        <button
          type="button"
          className="primary"
          style={{ cursor: phase === "processing" ? "progress" : "pointer" }}
          data-tool-primary
          data-jtbd-action="convert"
          data-shipsite-primary
          aria-disabled={phase === 'processing' ? 'true' : 'false'}
          onClick={() => void start()}
        >
          {label}
        </button>
        {zipPartial ? (
          <div className="zip-partial-warning">
            <strong>{t.partialWarning}</strong>
            {zipUrl && (
              <a data-zip="batch" href={zipUrl} download="partial-batch.zip" onClick={() => downloadGuard('zip', t.savedZipNote.replace('{name}', 'partial-batch.zip').replace('{n}', String(zipFiles)), () => track('export', { files: zipFiles, kind: 'partial-zip', mode }))}>
                {t.partial} · {zipFiles} {t.zipCount}
              </a>
            )}
            <p>{t.partialNote}</p>
          </div>
        ) : zipUrl ? (
          <a data-zip="batch" href={zipUrl} download="batch.zip" onClick={() => downloadGuard('zip', t.savedZipNote.replace('{name}', 'batch.zip').replace('{n}', String(zipFiles)), () => track('export', { files: zipFiles, kind: 'zip', mode }))}>
            {t.zip} · {zipFiles} {t.zipCount}
          </a>
        ) : null}
        {phase === 'result' && summary.ok > 0 && (
          <div className="delivery-save">
            <button type="button" className="quiet" onClick={() => void saveDelivery()}>{t.saveDelivery}</button>
            {deliveryNote && <p className="hint" role="status">{deliveryNote}</p>}
          </div>
        )}
        {items.length > 0 && <button type="button" className="quiet" onClick={clearQueue}>{t.clear}</button>}
      </div>
      <div className="result" role="status" data-tool-output="" data-state={phase === 'result' ? (summary.ok > 0 ? 'success' : 'error') : phase === 'processing' ? 'working' : 'waiting'}>
        <strong>{t.resultReady}</strong>
        <p>{summary.ok} {t.ok}, {summary.failed} {t.failed}</p>
        {downloadNote && <p className="hint" role="status">{downloadNote}</p>}
        {phase === 'result' && failedRows.length > 0 && (
          <ul className="failed-list">
            {failedRows.map((item) => <li key={item.id}>{item.name} — {item.error}</li>)}
          </ul>
        )}
        {phase === 'result' && summary.failed > 0 && (
          retryableFailed
            ? <button type="button" className="quiet" onClick={() => void retryFailed()}>{t.retryFailed}</button>
            : <p className="hint">{t.allPermanent}</p>
        )}
        {summary.ok > 0 && <p data-verified-markers="">{items.filter((item) => item.state === 'done').map((item) => item.marker === 'SOF2' ? 'Progressive JPEG (SOF2)' : item.marker === 'SOF0' ? 'Baseline JPEG (SOF0)' : item.marker).filter(Boolean).join(' ')}</p>}
      </div>
      <ol className="queue">
        {items.map((item) => (
          <li key={item.id} className="row" data-item-state={item.state} {...(item.marker ? { 'data-verified-file': item.marker } : {})}>
            <span className="name">{item.name}</span>
            <span className="meta">
              {item.state === 'done' && item.marker ? `${item.marker} · ${item.width}×${item.height} · ${item.path === 'unchanged' ? t.unchanged : item.path === 'coefficient' ? t.coefficient : t.reencode} · ${item.delta && item.delta > 0 ? '+' : ''}${item.delta ?? 0}` : item.state === 'failed' ? item.error : item.previewFailed ? t.preview : item.state === 'reading' ? t.inspect : t.queued}
            </span>
            {item.state === 'done' && item.outUrl && <a href={item.outUrl} download={item.outName ?? item.name} onClick={() => downloadGuard(item.outName ?? item.name, t.savedFileNote.replace('{name}', item.outName ?? item.name), () => track('export', { files: 1, kind: 'file', mode }))}>{t.download}</a>}
            {item.state === 'failed' && phase !== 'processing' && (
              item.permanent
                ? <span className="hint" data-permanent="true">{t.retryHopeless}</span>
                : <button type="button" className="quiet" onClick={() => void retryOne(item)}>{t.retryOne}</button>
            )}
            <button type="button" className="quiet" onClick={() => setItems((cur) => cur.filter((row) => row.id !== item.id))}>{t.remove}</button>
          </li>
        ))}
      </ol>

    </section>
    <p className="example-row">
      <button type="button" className="quiet" data-shipsite-example="golden-gate" onClick={loadExample}>{t.example}</button>
      <span data-shipsite-example-credit="golden-gate">
        &quot;The Golden Gate Bridge San Francisco United States&quot; by <a href="https://commons.wikimedia.org/wiki/User:Giuseppe_Milo">Giuseppe Milo</a>,{' '}
        <a href="https://creativecommons.org/licenses/by/3.0/" rel="license">CC BY 3.0</a>, via{' '}
        <a href="https://commons.wikimedia.org/wiki/File:The_Golden_Gate_Bridge_San_Francisco_United_States_(90321677).jpeg">Wikimedia Commons</a>.
      </span>
    </p>
    </>
  );
}
