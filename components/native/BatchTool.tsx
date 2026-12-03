'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {UiStrings} from '@/lib/ui-strings';

type Words = UiStrings;
type Item = {id:string;file:File;name:string;status:'queued'|'ok'|'failed';stage:keyof Words;preview:string;previewFailed?:boolean;src?:string;path?:keyof Words;width?:number;height?:number;delta?:number;blob?:Blob;url?:string;error?:boolean;marker?:string};
type WorkerOut = {stage?:keyof Words;info?:string;error?:keyof Words;done?:boolean;path?:keyof Words;blob?:Blob;result?:{marker?:string;width?:number;height?:number;delta?:number}};

function filename(file:File, used:Set<string>) {
  const stem = file.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}._ -]/gu, '').trim() || 'image';
  let name = `${stem}.jpg`, n = 2;
  while (used.has(name)) name = `${stem}-${n++}.jpg`;
  used.add(name);
  return name;
}
function url(blob:Blob) { return URL.createObjectURL(blob); }

export function BatchTool({t}:{t:Words}) {
  const [items,setItems] = useState<Item[]>([]);
  const [mode,setMode] = useState('progressive');
  const [quality,setQuality] = useState('85');
  const [width,setWidth] = useState('');
  const [background,setBackground] = useState('#ffffff');
  const [more,setMore] = useState(false);
  const [busy,setBusy] = useState(false);
  const [state,setState] = useState('idle');
  const inputRef = useRef<HTMLInputElement>(null);
  const epoch = useRef(0);
  const worker = useRef<Worker|null>(null);
  const ready = items.filter(x => x.blob);
  const failed = items.filter(x => x.error);
  const qualityBad = quality !== '' && (Number(quality) < 1 || Number(quality) > 100 || Number.isNaN(Number(quality)));
  const widthBad = width !== '' && (!/^\d+$/.test(width) || Number(width) < 1);
  const canStart = items.length > 0 && !qualityBad && !widthBad && !busy;

  function syncInput(next:Item[]) {
    const input = inputRef.current;
    if (!input) return;
    const transfer = new DataTransfer();
    next.forEach(item => transfer.items.add(item.file));
    input.files = transfer.files;
  }
  function add(list:File[]) {
    const accepted = list.filter(file => /image\/(jpeg|png|webp)/.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name));
    if (!accepted.length) return;
    setItems(prev => {
      const used = new Set(prev.map(item => item.name));
      const next = [...prev, ...accepted.map(file => ({id:crypto.randomUUID(), file, name:filename(file, used), status:'queued' as const, stage:'queued' as const, preview:URL.createObjectURL(file)}))];
      queueMicrotask(() => syncInput(next));
      return next;
    });
  }
  function remove(id:string) {
    setItems(prev => {
      const next = prev.filter(item => item.id !== id);
      queueMicrotask(() => syncInput(next));
      return next;
    });
  }
  function clear() {
    epoch.current += 1;
    worker.current?.terminate();
    setBusy(false);
    setState('idle');
    setItems([]);
    queueMicrotask(() => syncInput([]));
  }
  function update(id:string, patch:Partial<Item>) {
    setItems(prev => prev.map(item => item.id === id ? {...item, ...patch} : item));
  }

  async function start() {
    if (!canStart) return;
    const version = ++epoch.current;
    setBusy(true);
    setState('working');
    const q = Number(quality) || 85;
    const max = width ? Number(width) : 0;
    for (const item of items) {
      if (epoch.current !== version) return;
      update(item.id, {stage:'inspect', status:'queued', error:false, blob:undefined, marker:undefined});
      const bytes = await item.file.arrayBuffer();
      if (epoch.current !== version) return;
      await new Promise<void>(resolve => {
        const w = new Worker('/codec/process.js');
        worker.current = w;
        const stop = () => { w.terminate(); resolve(); };
        w.onmessage = ({data}:{data:WorkerOut}) => {
          if (epoch.current !== version) return stop();
          if (data.stage) update(item.id, {stage:data.stage, ...(data.info ? {src:data.info, marker:data.info} : {})});
          else if (data.error) { update(item.id, {stage:data.error, status:'failed', error:true}); stop(); }
          else if (data.done) {
            const marker = data.result?.marker || '';
            update(item.id, {stage:'ok', status:'ok', path:data.path, blob:data.blob, url:data.blob ? url(data.blob) : undefined, marker, ...data.result});
            stop();
          }
        };
        w.onerror = () => { update(item.id, {stage:'damaged', status:'failed', error:true}); stop(); };
        w.postMessage({bytes, name:item.file.name, type:item.file.type, mode, quality:q, width:max, background}, [bytes]);
      });
    }
    if (epoch.current === version) { setBusy(false); setState('success'); }
  }

  useEffect(() => () => { epoch.current += 1; worker.current?.terminate(); }, []);
  const summary = useMemo(() => `${ready.length} ${t.ok}, ${failed.length} ${t.failed}`, [ready.length, failed.length, t]);

  return <section id="tool" className="tool" data-capability="batch-jpeg" data-operation="convert" data-state={state}>
    <div className="drop" onDragOver={e => { e.preventDefault(); e.currentTarget.classList.add('over'); }} onDragLeave={e => e.currentTarget.classList.remove('over')} onDrop={e => { e.preventDefault(); e.currentTarget.classList.remove('over'); add([...e.dataTransfer.files]); }}>
      <p>{t.drop}</p>
      <label className="choose">{t.choose}<input ref={inputRef} type="file" aria-label={t.choose} id="images" data-tool-input="images" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={e => add([...(e.target.files || [])])} /></label>
    </div>
    <div className="settings">
      <label>{t.mode}<select data-tool-input="mode" value={mode} onChange={e => setMode(e.target.value)}><option value="progressive">{t.progressive}</option><option value="baseline">{t.baseline}</option></select></label>
      <button type="button" className="quiet" aria-expanded={more} onClick={() => setMore(v => !v)}>{t.more}</button>
      {more && <div className="more">
        <label>{t.quality}<input data-tool-input="quality" inputMode="numeric" value={quality} onChange={e => setQuality(e.target.value)} />{qualityBad && <span role="alert">{t.qualityError}</span>}</label>
        <label>{t.width}<input data-tool-input="width" inputMode="numeric" value={width} placeholder={t.original} onChange={e => setWidth(e.target.value)} />{widthBad && <span role="alert">{t.fixWidth}</span>}</label>
        <label>{t.background}<select data-tool-input="background" value={background} onChange={e => setBackground(e.target.value)}><option value="#ffffff">{t.white}</option><option value="#000000">{t.black}</option><option value="white">white</option><option value="black">black</option></select></label>
        <p>{t.settingsHint}</p>
      </div>}
    </div>
    <button type="button" className="primary-button" data-tool-primary aria-disabled={canStart ? undefined : 'true'} onClick={() => { if (canStart) void start(); else inputRef.current?.focus(); }}>{busy ? t.working : canStart ? t.start : t.missing}</button>
    {busy && <button type="button" onClick={clear}>{t.stop}</button>}
    {busy && <p role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={ready.length + failed.length}>{t.working}: {ready.length + failed.length}/{items.length}</p>}
    <div data-tool-output data-state={state}>
      {items.length > 0 && <p data-tool-status>{state === 'success' ? summary : `${items.length} ${t.files}`}</p>}
      {items.length > 0 && <ul>{items.map(item => <li key={item.id} data-verified-file={item.blob ? '' : undefined} data-file-error={item.error ? '' : undefined}>
        <span className="name">{item.name}</span>
        <span>{item.marker || t[item.stage]}</span>
        {item.blob && <a href={item.url} download={item.name}>{t.download}</a>}
        <button type="button" onClick={() => remove(item.id)}>{t.remove}</button>
      </li>)}</ul>}
      {ready.length > 0 && <button type="button" onClick={clear}>{t.clear}</button>}
    </div>
  </section>;
}
