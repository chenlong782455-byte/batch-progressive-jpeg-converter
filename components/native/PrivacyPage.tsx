import type {NativeRouteProps} from './registry';
import {Passage,renderCopy} from './Copy';
import {SiteHeader,SiteFooter} from '../site/SiteChrome';
import {uiStringsFor} from '@/lib/ui-strings';
export default function PrivacyPage({config,route,content}:NativeRouteProps){const t=uiStringsFor(config.language);return <><SiteHeader config={config} path={route.path}/><main id="main-content" className="wrap interior"><h1>{content.h1}</h1><p className="lede">{renderCopy(content.heroText)}</p><div className="policy-grid"><nav>{content.sections.map(s=><a key={s.id} href={"#"+s.id}>{s.title}</a>)}</nav><article>{content.sections.map(s=><section key={s.id} id={s.id}><Passage section={s}/></section>)}<a href="/#tool">{t.returnTool}</a></article></div></main><SiteFooter config={config}/></>}
