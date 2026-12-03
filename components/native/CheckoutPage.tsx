import type {NativeRouteProps} from './registry';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {Passage,renderCopy} from './Copy';
import CheckoutHandoff from './CheckoutHandoff';
export default function CheckoutPage({content,config}:NativeRouteProps){return <><SiteHeader config={config} currentPath="/checkout/"/><main id="main-content" className="paper-page checkout-page wrap"><article><header className="inner-hero checkout-hero"><div><h1>{content.h1}</h1><p className="lede">{renderCopy(content.heroText)}</p></div></header><div className="checkout-layout"><CheckoutHandoff/><div className="checkout-steps">{content.sections.map(s=><section key={s.id} id={s.id}><Passage section={s}/></section>)}</div></div></article></main><SiteFooter config={config}/></>}