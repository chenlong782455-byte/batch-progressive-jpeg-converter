'use client';
// The header's account controls (owner-accounts.md, "AccountArea"): the Google
// start link renders only from GET /api/auth/config's answer — ready true
// enables the working link; explicit false shows a disabled "Sign-in coming
// soon" button with no address; a failed or invalid answer offers a retry in
// place. Until the answer arrives nothing renders, so an unconfigured deploy
// never shows a dead link, and free use and guest checkout stay untouched.
import {useEffect, useState} from 'react';
import type {SiteConfig} from '@/lib/site-config';
import {uiStringsFor} from '@/lib/ui-strings';

type ConfigState = {state:'pending'} | {state:'ready'} | {state:'soon'} | {state:'error'};

export function AccountArea({config}:{config:SiteConfig}){
  const t = uiStringsFor(config.language);
  const [answer, setAnswer] = useState<ConfigState>({state:'pending'});
  const load = () => {
    setAnswer({state:'pending'});
    fetch('/api/auth/config', {headers:{accept:'application/json'}})
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: unknown) => {
        const ready = data && typeof data === 'object' ? (data as {sign_in_ready?:unknown}).sign_in_ready : undefined;
        setAnswer(typeof ready === 'boolean' ? {state: ready ? 'ready' : 'soon'} : {state:'error'});
      })
      .catch(() => setAnswer({state:'error'}));
  };
  useEffect(() => { load(); }, []);
  if (answer.state === 'ready') return <a href="/api/auth/google/start" data-shipsite-google-login>{t.signInGoogle}</a>;
  if (answer.state === 'soon') return <button type="button" disabled data-shipsite-google-login-soon="">{t.signInSoon}</button>;
  if (answer.state === 'error') return <button type="button" onClick={load} data-shipsite-sign-in-retry="">{t.signInRetry}</button>;
  return null;
}
