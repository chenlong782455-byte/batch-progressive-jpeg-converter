'use client';

import { useEffect, useRef, useState } from 'react';

type CheckResult = {
  name: string;
  marker: '' | 'SOF0' | 'SOF2';
  width: number;
  height: number;
};

function framesOf(bytes: Uint8Array) {
  const frames: { marker: 'SOF0' | 'SOF2'; width: number; height: number }[] = [];
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return frames;
  let i = 2;
  while (i + 1 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i += 1;
      continue;
    }
    while (bytes[i + 1] === 0xff) i += 1;
    const marker = bytes[i + 1];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2;
      continue;
    }
    if (i + 3 >= bytes.length) break;
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    if (length < 2 || i + 2 + length > bytes.length) break;
    if (marker === 0xc0 || marker === 0xc2) {
      frames.push({
        marker: marker === 0xc0 ? 'SOF0' : 'SOF2',
        height: (bytes[i + 5] << 8) | bytes[i + 6],
        width: (bytes[i + 7] << 8) | bytes[i + 8],
      });
    }
    i += 2 + length;
  }
  return frames;
}

function readJpeg(bytes: Uint8Array): { marker: CheckResult['marker']; width: number; height: number } {
  const frames = framesOf(bytes);
  if (!frames.length) return { marker: '', width: 0, height: 0 };
  const best = frames.reduce((a, b) => (b.width * b.height >= a.width * b.height ? b : a));
  return best;
}

async function readOne(file: File): Promise<CheckResult> {
  const name = file.name || 'pasted image';
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const read = readJpeg(bytes);
    return { name, marker: read.marker, width: read.width, height: read.height };
  } catch {
    return { name, marker: '', width: 0, height: 0 };
  }
}

function labelOf(result: CheckResult) {
  return result.marker === 'SOF2'
    ? 'progressive JPEG'
    : result.marker === 'SOF0'
      ? 'baseline JPEG'
      : 'encoding cannot be determined';
}

const MAX_FILES = 100;

export default function JpegCheck() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [results, setResults] = useState<CheckResult[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFiles(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    setResults(null);
    try {
      const queue = files.slice(0, MAX_FILES);
      const out: CheckResult[] = [];
      for (const file of queue) {
        out.push(await readOne(file));
        setResults([...out]);
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const files: File[] = [];
      for (const item of Array.from(event.clipboardData?.items ?? [])) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length) {
        event.preventDefault();
        void onFiles(files);
      }
    }
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);

  return (
    <div className="check-tool" id="check">
      <div className="check-drop">
        <label htmlFor="jpeg-check-file">Select one or more JPEGs</label>
        <input
          id="jpeg-check-file"
          ref={inputRef}
          type="file"
          accept="image/jpeg,.jpg,.jpeg"
          multiple
          onChange={(event) => {
            void onFiles(Array.from(event.target.files ?? []));
            event.target.value = '';
          }}
        />
        <button type="button" onClick={() => inputRef.current?.click()}>Choose JPEGs</button>
        <p className="hint">Or paste an image with Ctrl+V. Images are processed on your device; files are not uploaded.</p>
      </div>
      <div className="check-result" aria-live="polite">
        {busy && !results && <p>Reading the start of frame…</p>}
        {!busy && !results && <p>The verdict appears here after you paste or pick a JPEG.</p>}
        {results && results.map((result) => (
          <div key={result.name + result.width + result.height} className="check-row">
            <p className="check-name">{result.name}</p>
            <p className="check-label">{labelOf(result)}</p>
            {result.marker && result.width > 0 && result.height > 0 && (
              <p className="hint">{result.marker} · {result.width} × {result.height}</p>
            )}
          </div>
        ))}
        {busy && results && <p className="hint">Reading the start of frame…</p>}
      </div>
    </div>
  );
}
