import type {NativeRouteProps} from './registry';
import {Passage,renderCopy} from './Copy';
import {SiteHeader,SiteFooter} from '../site/SiteChrome';
import {uiStringsFor} from '@/lib/ui-strings';
export default function AboutPage({config,route,content}:NativeRouteProps){const t=uiStringsFor(config.language);return <><SiteHeader config={config} path={route.path}/><main id="main-content" className="wrap interior"><article><header className="about-intro"><div><h1>{content.h1}</h1><p className="lede">{renderCopy(content.heroText)}</p></div></header><div className="about-method">{content.sections.map(s=><section key={s.id} id={s.id}><Passage section={s}/></section>)}</div><a href="/#tool">{t.returnTool}</a></article></main><SiteFooter config={config}/></>}
