'use client';

import { useRef, useState } from 'react';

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

function readJpeg(bytes: Uint8Array): CheckResult['marker'] extends string ? { marker: CheckResult['marker']; width: number; height: number } : never {
  const frames = framesOf(bytes);
  if (!frames.length) return { marker: '', width: 0, height: 0 };
  const best = frames.reduce((a, b) => (b.width * b.height >= a.width * a.height ? b : a));
  return best;
}

export default function JpegCheck() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState<CheckResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setFileName(file.name || 'image');
    setResult(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const read = readJpeg(bytes);
      setResult({ name: file.name || 'image', marker: read.marker, width: read.width, height: read.height });
    } catch {
      setResult({ name: file.name || 'image', marker: '', width: 0, height: 0 });
    } finally {
      setBusy(false);
    }
  }

  const label = !result
    ? ''
    : result.marker === 'SOF2'
      ? 'progressive JPEG'
      : result.marker === 'SOF0'
        ? 'baseline JPEG'
        : 'encoding cannot be determined';

  return (
    <div className="check-tool" id="check">
      <div className="check-drop">
        <label htmlFor="jpeg-check-file">Select a JPEG</label>
        <input
          id="jpeg-check-file"
          ref={inputRef}
          type="file"
          accept="image/jpeg,.jpg,.jpeg"
          onChange={(event) => {
            const file = event.target.files?.[0];
            void onFile(file);
            event.target.value = '';
          }}
        />
        <button type="button" onClick={() => inputRef.current?.click()}>Choose JPEG</button>
        <p className="hint">The file stays on this device. Nothing is uploaded, converted, or rewritten.</p>
      </div>
      <div className="check-result" aria-live="polite">
        {busy && <p>Reading the start of frame…</p>}
        {!busy && !result && <p>The result appears here after you select a JPEG.</p>}
        {!busy && result && (
          <>
            <p className="check-name">{result.name}</p>
            <p className="check-label">{label}</p>
            {result.marker && result.width > 0 && result.height > 0 && (
              <p className="hint">{result.marker} · {result.width} × {result.height}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
