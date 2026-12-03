import type {NativeRouteProps} from './registry';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {Passage,renderCopy} from './Copy';
import ContactForm from './ContactForm';
import {uiStringsFor} from '@/lib/ui-strings';
export default function ContactPage({content,config}:NativeRouteProps){const t=uiStringsFor(config.language);return <><SiteHeader config={config} currentPath="/contact/"/><main id="main-content" className="paper-page contact-page"><article><header className="inner-hero contact-hero"><div><h1>{content.h1}</h1><p className="lede">{renderCopy(content.heroText)}</p></div></header><div className="contact-layout"><section className="contact-form-wrap" aria-labelledby="write-us"><h2 id="write-us">{t.writeOwner}</h2><ContactForm t={t}/></section><div className="contact-guides">{content.sections.map(s=><section id={s.id} key={s.id}><Passage section={s}/></section>)}</div></div></article></main><SiteFooter config={config}/></>}