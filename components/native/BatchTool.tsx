"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { UiStrings } from "@/lib/ui-strings";
import {
  convertFile,
  decodeAny,
  readScan,
  uniqueName,
  zipStore,
  type ScanKind,
} from "@/lib/jpeg";

type ItemStatus = "pending" | "running" | "pass" | "skip" | "fail";

type Item = {
  id: string;
  name: string;
  bytes: Uint8Array;
  status: ItemStatus;
  note: string;
  width?: number;
  height?: number;
  scan?: ScanKind;
  delta?: number;
  out?: Uint8Array;
  outName?: string;
  error?: string;
};

type Props = {
  strings: UiStrings;
  sampleBytes: number[];
  sampleName: string;
  sampleCredit: string;
};

function formatDelta(n: number): string {
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  const abs = Math.abs(n);
  if (abs >= 1024) return `${sign}${(abs / 1024).toFixed(1)} KB`;
  return `${sign}${abs} B`;
}

function scanLabel(scan: ScanKind | undefined): string {
  if (scan === "progressive") return "SOF2";
  if (scan === "baseline") return "SOF0";
  return "—";
}

export function BatchTool({ strings, sampleBytes, sampleName, sampleCredit }: Props) {
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<Item[]>([]);
  const encodingRef = useRef<"progressive" | "baseline">("progressive");
  const qualityRef = useRef(85);
  const backgroundRef = useRef("#ffffff");
  const runLock = useRef(false);
  const wantRun = useRef(false);
  const [items, setItems] = useState<Item[]>([]);
  itemsRef.current = items;
  const [target, setTarget] = useState<"progressive" | "baseline">("progressive");
  const [quality, setQuality] = useState(85);
  const [background, setBackground] = useState("#ffffff");
  const [advanced, setAdvanced] = useState(false);
  const [over, setOver] = useState(false);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [current, setCurrent] = useState(0);
  const [eta, setEta] = useState<number | null>(null);
  const [zipUrl, setZipUrl] = useState<string | null>(null);
  const [zipCount, setZipCount] = useState(0);
  const [errorLine, setErrorLine] = useState("");
  const started = useRef(0);
  const urls = useRef<string[]>([]);

  useEffect(() => () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const counts = useMemo(() => {
    const pass = items.filter((i) => i.status === "pass").length;
    const skip = items.filter((i) => i.status === "skip").length;
    const fail = items.filter((i) => i.status === "fail").length;
    return { pass, skip, fail };
  }, [items]);

  const bigPixels = items.some((i) => (i.width ?? 0) * (i.height ?? 0) > 4_000_000);
  const state = running ? "processing" : items.some((i) => i.status === "pass" || i.status === "skip") ? "success" : items.some((i) => i.status === "fail") ? "validation_error" : items.length ? "selected_or_uploaded" : "empty";

  function addFiles(list: FileList | File[]) {
    const files = Array.from(list);
    setErrorLine("");
    setZipUrl(null);
    const enc = encodingRef.current;
    const q = qualityRef.current;
    const bg = backgroundRef.current;
    // Read the bytes, then yield so the file input's change handler can return.
    // A 12-megapixel encode inside that handler holds Playwright's setInputFiles
    // for the whole job, which times out a real photo. Conversion starts on the
    // next turn and paints each row as it finishes.
    return (async () => {
      const ready: Item[] = [];
      for (const file of files) {
        const id = `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`;
        const bytes = new Uint8Array(await file.arrayBuffer());
        ready.push({ id, name: file.name, bytes, status: "pending", note: "" });
      }
      flushSync(() => setItems((prev) => [...prev, ...ready]));
      await new Promise((resolve) => setTimeout(resolve, 0));
      const used = new Set(itemsRef.current.map((item) => item.outName).filter(Boolean) as string[]);
      for (const item of ready) {
        const decoded = await decodeAny(item.bytes);
        if (!decoded) {
          const failed = { ...item, status: "fail" as const, note: strings.fileError, error: strings.fileError };
          flushSync(() => setItems((prev) => prev.map((row) => (row.id === item.id ? failed : row))));
          continue;
        }
        const result = await convertFile(item.bytes, enc, q, bg, q !== 85);
        const verified = readScan(result.bytes).kind;
        const next: Item = result.status === "fail" || verified !== enc
          ? {
              ...item, status: "fail",
              note: result.note || strings.fileError,
              error: result.note || strings.fileError,
              width: result.width || decoded.width,
              height: result.height || decoded.height,
            }
          : {
              ...item,
              status: result.status === "skip" ? "skip" : "pass",
              note: `${readScan(result.bytes).marker ?? verified} · ${result.width}×${result.height} · ${result.status === "skip" ? strings.statusSkip : formatDelta(result.delta)}`,
              width: result.width, height: result.height, scan: verified,
              delta: result.status === "skip" ? 0 : result.delta,
              out: result.bytes,
              outName: uniqueName(result.status === "skip" ? item.name : item.name.replace(/\.[^.]+$/, "") + ".jpg", used),
            };
        flushSync(() => setItems((prev) => prev.map((row) => (row.id === item.id ? next : row))));
      }
    })();
  }

  useEffect(() => {
    if (!wantRun.current || !items.length || running || runLock.current) return;
    wantRun.current = false;
    void run();
  }, [items, running]);

  async function run() {
    const queue = itemsRef.current;
    if (runLock.current) return;
    if (!queue.length) {
      wantRun.current = true;
      fileRef.current?.focus();
      return;
    }
    runLock.current = true;
    wantRun.current = false;
    const unsupported = queue.filter((item) => item.error && !item.width);
    if (unsupported.length === queue.length) {
      setItems(queue.map((item) => ({ ...item, status: "fail" as const, note: strings.fileError })));
      runLock.current = false;
      return;
    }
    setRunning(true);
    setDone(0);
    setCurrent(0);
    setEta(null);
    setZipUrl(null);
    setErrorLine("");
    started.current = performance.now();
    const used = new Set<string>();
    const outItems: Item[] = queue.map((item) => ({ ...item, status: item.status === "fail" && item.error ? "fail" : "pending", out: undefined }));
    setItems(outItems);
    for (let i = 0; i < outItems.length; i++) {
      setCurrent(i + 1);
      const item = outItems[i];
      if (item.status === "fail" && item.error && !item.width) {
        setDone(i + 1);
        continue;
      }
      outItems[i] = { ...item, status: "running", note: strings.statusRunning };
      setItems([...outItems]);
      try {
        const result = await convertFile(item.bytes, target, quality, background, quality !== 85);
        const outName = uniqueName(item.name.replace(/\.[^.]+$/, "") + ".jpg", used);
        if (result.status === "fail") {
          outItems[i] = { ...item, status: "fail", note: result.note, error: result.note, width: result.width, height: result.height };
        } else if (result.status === "skip") {
          const kept = uniqueName(item.name, used);
          outItems[i] = {
            ...item,
            status: "skip",
            note: `${readScan(result.bytes).marker ?? result.scan} · ${result.width}×${result.height} · ${strings.statusSkip}`,
            scan: result.scan,
            width: result.width,
            height: result.height,
            delta: 0,
            out: result.bytes,
            outName: kept,
          };
        } else {
          const verified = readScan(result.bytes).kind;
          if (verified !== target) {
            outItems[i] = { ...item, status: "fail", note: strings.fileError, error: "Marker did not match the chosen encoding." };
          } else {
            outItems[i] = {
              ...item,
              status: "pass",
              note: `${readScan(result.bytes).marker ?? verified} · ${result.width}×${result.height} · ${formatDelta(result.delta)}`,
              scan: verified,
              width: result.width,
              height: result.height,
              delta: result.delta,
              out: result.bytes,
              outName,
            };
          }
        }
      } catch (err) {
        outItems[i] = { ...item, status: "fail", note: strings.fileError, error: err instanceof Error ? err.message : strings.fileError };
      }
      setDone(i + 1);
      const elapsed = (performance.now() - started.current) / 1000;
      const left = ((outItems.length - (i + 1)) * elapsed) / (i + 1);
      setEta(Math.max(0, Math.round(left)));
      setItems([...outItems]);
      await new Promise((r) => setTimeout(r, 0));
    }
    const passed = outItems.filter((item) => (item.status === "pass" || item.status === "skip") && item.out && item.outName);
    if (passed.length) {
      const files = passed.map((item) => ({ name: item.outName as string, data: item.out as Uint8Array }));
      const list = [
        "Batch Progressive JPEG Converter",
        `Encoding asked: ${target}`,
        `Passed: ${outItems.filter((i) => i.status === "pass").length}`,
        `Skipped: ${outItems.filter((i) => i.status === "skip").length}`,
        `Failed: ${outItems.filter((i) => i.status === "fail").length}`,
        "",
        ...outItems.map((item) => `${item.status.toUpperCase()}\t${item.outName ?? item.name}\t${item.note}`),
      ].join("\n");
      files.push({ name: "batch-list.txt", data: new TextEncoder().encode(list) });
      const zip = zipStore(files);
      const url = URL.createObjectURL(new Blob([zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer], { type: "application/zip" }));
      urls.current.push(url);
      setZipUrl(url);
      setZipCount(passed.length);
    }
    setRunning(false);
    runLock.current = false;
  }
  itemsRef.current = items;
  encodingRef.current = target;
  qualityRef.current = quality;
  backgroundRef.current = background;
  useEffect(() => {
    if (!wantRun.current || !items.length) return;
    wantRun.current = false;
    void run();
  }, [items]);

  function downloadOne(item: Item) {
    if (!item.out || !item.outName) return;
    const url = URL.createObjectURL(new Blob([item.out.buffer.slice(item.out.byteOffset, item.out.byteOffset + item.out.byteLength) as ArrayBuffer], { type: "image/jpeg" }));
    urls.current.push(url);
    const a = document.createElement("a");
    a.href = url;
    a.download = item.outName;
    a.click();
  }

  function loadSample() {
    const bytes = Uint8Array.from(sampleBytes);
    setItems([{
      id: "sample",
      name: sampleName,
      bytes,
      status: "pending",
      note: strings.toEncode,
      scan: readScan(bytes).kind,
    }]);
    void decodeAny(bytes).then((decoded) => {
      if (!decoded) return;
      setItems([{
        id: "sample",
        name: sampleName,
        bytes,
        status: "pending",
        note: decoded.scan === "other" ? strings.toEncode : `${strings.verified} ${readScan(bytes).marker ?? decoded.scan}`,
        width: decoded.width,
        height: decoded.height,
        scan: decoded.scan,
      }]);
    });
  }

  const primaryLabel = running ? strings.primaryWorking : items.length ? strings.primaryReady : strings.primaryEmpty;

  return (
    <div
      className="tool-card"
      id="converter"
      data-tool="batch-scan-check" data-capability="batch-scan-check" data-operation="batch-scan-check"
      data-tool-state={state}
      data-state={running ? "processing" : errorLine ? "error" : items.some((item) => item.status === "pass" || item.status === "skip") ? "success" : items.some((item) => item.status === "fail") ? "error" : "idle"}
    >
      <div
        className={over ? "drop drag-over" : "drop"}
        data-drop
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
      >
        <p>{strings.dropHint}</p>
        <label className="choose file-slot" htmlFor={inputId}>
          {strings.chooseFiles}
          <input
            ref={fileRef}
            id={inputId}
            data-tool-input="files"
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            multiple
            onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }}
          />
        </label>
      </div>
      {items.length > 30 ? <p className="hint warn" role="status">{strings.largeBatch}</p> : null}
      {bigPixels ? <p className="hint warn" role="status">{strings.largePixels}</p> : null}
      <div className="row scan-choice" data-signature="scan-mode">
        <button
          type="button"
          className="btn btn-primary"
          data-tool-primary
          aria-disabled={items.length === 0 || running ? "true" : "false"}
          aria-busy={running ? "true" : undefined}
          onClick={() => { if (!running) void run(); }}
        >
          {primaryLabel}
        </button>
      </div>
      {errorLine ? <p className="hint" data-tool-status role="alert">{errorLine}</p> : <p className="hint sr-only" data-tool-status>{strings.privacyHint}</p>}
      <button type="button" className="more" aria-expanded={advanced} onClick={() => setAdvanced((v) => !v)}>
        {advanced ? strings.fewerOptions : strings.moreOptions}
      </button>
      <div className={advanced ? "advanced" : "advanced folded"} hidden={!advanced}>
          <p className="hint">{strings.notLossless}</p>
          <label className="scan-label">
            {strings.encodingLabel}
            <select className="scan-select" aria-label={strings.encodingLabel}
              name="encoding"
              data-tool-input="encoding"
              value={target}
              onChange={(e) => setTarget(e.target.value === "baseline" ? "baseline" : "progressive")}
            >
              <option value="progressive">{strings.progressive}</option>
              <option value="baseline">{strings.baseline}</option>
            </select>
          </label>
          <label>
            {strings.qualityLabel}
            <select name="quality" data-tool-input="quality" value={String(quality)} onChange={(e) => setQuality(Number(e.target.value))}>
              <option value="75">75</option>
              <option value="85">85</option>
              <option value="95">95</option>
            </select>
          </label>
          <label>
            {strings.backgroundLabel}
            <input type="color" value={background} data-tool-input="background" onChange={(e) => setBackground(e.target.value)} />
          </label>
          <p className="hint">{strings.advancedNote}</p>
      </div>
      {running ? (
        <div className="scan" role="status">
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={done}>
            <i style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} />
          </div>
          <p>{strings.progressLine.replace("{n}", String(current)).replace("{total}", String(items.length))}{eta != null ? ` · ${strings.eta.replace("{s}", `${eta}s`)}` : ""}</p>
        </div>
      ) : null}
      <div className="result" data-tool-output data-state={errorLine && !running ? "error" : running ? "processing" : counts.pass + counts.skip > 0 ? "success" : counts.fail && !items.some((i) => i.status === "pending") ? "error" : "idle"}>
          {items.length > 0 ? <p className="count">{strings.counts.replace("{pass}", String(counts.pass)).replace("{skip}", String(counts.skip)).replace("{fail}", String(counts.fail))}</p> : null}
          {zipUrl ? <a className="btn dl-zip" href={zipUrl} download="passed-jpegs.zip" data-tool-download="zip">{strings.downloadZip} ({zipCount})</a> : null}
          {zipUrl ? <p className="hint">{strings.zipNote.replace("{n}", String(zipCount))}</p> : null}
          <ul className="queue">
            {items.map((item) => (
              <li key={item.id} data-file-status={item.status}>
                <span className="q-name">{item.name}</span>
                <span className={`q-note ${item.status}`}>{item.note}</span>
                {item.out && item.outName ? (
                  <button type="button" className="text-link" data-tool-download="file" onClick={() => downloadOne(item)}>{strings.downloadFile}</button>
                ) : null}
              </li>
            ))}
          </ul>
      </div>
      <p className="sample-row">
        <button type="button" className="text-link" data-shipsite-example="files" onClick={loadSample}>{strings.sampleButton}</button>
        <span className="hint sample-credit" data-shipsite-example-credit>{sampleCredit}</span>
        {items.length ? <button type="button" className="text-link" onClick={() => { setItems([]); setZipUrl(null); }}>{strings.clearQueue}</button> : null}
      </p>
    </div>
  );
}
