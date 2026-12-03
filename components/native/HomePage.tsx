import {BatchTool} from './BatchTool';
import type {NativeRouteProps} from './registry';
import {SiteHeader,SiteFooter} from '../site/SiteChrome';
import {uiStringsFor} from '@/lib/ui-strings';
import {renderCopy,Passage,Questions} from './Copy';
export default function HomePage({content,config,route}:NativeRouteProps){const t=uiStringsFor(config.language);return <><SiteHeader config={config} path={route.path}/><main id="main-content" className="wrap" data-capability="batch-jpeg" data-operation="client-image"><p className="updated"><time dateTime="2026-12-03">Updated 3 December 2026</time></p><h1>{content.h1}</h1><p className="lede">{renderCopy(content.heroText)}</p><BatchTool t={t}/><div className="tool-notes">{content.ctas.map(c=><a key={c.href} href={c.href}>{c.label}</a>)}</div>{content.sections.map((s,i)=><section key={s.id} className={'lesson '+(s.image?'illustrated':'reading')} id={s.id}><Passage section={s}/>{i===content.sections.length-1&&<a className="cta" href="#tool">{t.returnTool}</a>}</section>)}<Questions faq={content.faq} title={t.questionsTitle}/></main><SiteFooter config={config}/></>}
