import {BatchTool} from './BatchTool';
import type {NativeRouteProps} from './registry';
import {SiteHeader,SiteFooter} from '../site/SiteChrome';
import {uiStringsFor} from '@/lib/ui-strings';
import {renderCopy,Passage,Questions} from './Copy';
export default function HomePage({content,config,route}:NativeRouteProps){
  const t=uiStringsFor(config.language);
  return <>
    <SiteHeader config={config} path={route.path}/>
    <main id="main-content" className="wrap">
      <div data-tool="batch-jpeg" data-capability="batch-jpeg" data-operation="client-image">
      <h1>{content.h1}</h1>
      <p className="lede">{renderCopy(content.heroText)}</p>
      <p className="checked"><time dateTime="2026-12-03">Updated 2026-12-03</time></p>
      <BatchTool t={t}/>
      </div>
      <div className="tool-notes">{content.ctas.map(c=><a key={c.href} href={c.href}>{c.label}</a>)}</div>
      <div className="home-reading">
        {content.sections.map((s,i)=><section key={s.id} className={'lesson '+(s.image?'illustrated':'reading')} id={s.id}><Passage section={s}/>{i===content.sections.length-1&&<a className="cta" href="#tool">{t.returnTool}</a>}</section>)}
        <Questions faq={content.faq} title={t.questionsTitle}/>
      </div>
    </main>
    <SiteFooter config={config}/>
  </>;
}
