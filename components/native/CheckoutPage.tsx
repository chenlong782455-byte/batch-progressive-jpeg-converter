'use client';
import {useEffect} from 'react';
import type {NativeRouteProps} from './registry';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {Passage,renderCopy} from './Copy';
import {uiStringsFor} from '@/lib/ui-strings';

export default function CheckoutPage({content,config,route}:NativeRouteProps){
  const t=uiStringsFor(config.language);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const fromQuery = params.get('sid') || '';
    let sid = /^[0-9a-f]{16}$/.test(fromQuery) ? fromQuery : '';
    try {
      if (!sid) sid = sessionStorage.getItem('shipsite_sid') || '';
      if (/^[0-9a-f]{16}$/.test(sid)) sessionStorage.setItem('shipsite_sid', sid);
    } catch { /* a checkout page without storage still renders */ }
  }, []);
  return <>
    <SiteHeader config={config} path={route.path}/>
    <main id="main-content" className="paper-page checkout-page wrap">
      <article>
        <header className="inner-hero checkout-hero">
          <div>
            <h1>{content.h1}</h1>
            <p className="lede">{renderCopy(content.heroText)}</p>
          </div>
        </header>
        <section className="checkout-card" aria-labelledby="checkout-title">
          <h2 id="checkout-title">{t.comingSoon}</h2>
          <p className="coming">{t.checkoutFailed}</p>
          <a className="secondary-button" href="/">{t.useFree}</a>
        </section>
        <div className="checkout-steps">
          {content.sections.map(s=><section key={s.id} id={s.id}><Passage section={s}/></section>)}
        </div>
      </article>
    </main>
    <SiteFooter config={config}/>
  </>;
}
