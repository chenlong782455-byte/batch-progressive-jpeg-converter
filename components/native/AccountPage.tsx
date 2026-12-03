import type {NativeRouteProps} from './registry';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {Passage,renderCopy} from './Copy';
import AccountWorkspace from './AccountWorkspace';
export default function AccountPage({content,config}:NativeRouteProps){return <><SiteHeader config={config} currentPath="/account/"/><main id="main-content" className="paper-page account-page wrap"><header className="inner-hero account-hero"><div><h1>{content.h1}</h1><p className="lede">{renderCopy(content.heroText)}</p></div></header><AccountWorkspace/><div className="account-explain">{content.sections.map(s=><section key={s.id} id={s.id}><Passage section={s}/></section>)}</div></main><SiteFooter config={config}/></>}