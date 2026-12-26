'use client';
import {usePathname} from 'next/navigation';
import type {SiteConfig} from '@/lib/site-config';
import {uiStringsFor} from '@/lib/ui-strings';
import {PageViewBeacon} from '@/lib/events';
import {AccountArea} from '@/components/AccountArea';
type Props={config:SiteConfig;path?:string;currentPath?:string};
export function SiteHeader({config,currentPath,path}:Props){const t=uiStringsFor(config.language),here=currentPath||path||usePathname()||'',links=config.nav.map(a=><a key={a.href} href={a.href} aria-current={here===a.href?'page':undefined}>{a.label}</a>),signIn=<AccountArea config={config}/>;const account=<><a href="/api/pay/restore" data-shipsite-restore-purchase>{t.restorePurchase}</a><a href="/api/pay/portal" data-shipsite-billing-portal="">{t.manageOrCancel}</a></>;return <><PageViewBeacon/><a className="skip" href="#main-content">{t.skip}</a><header className="wrap top"><a className="brand" href="/" aria-label={config.brandName}>{config.brandLogo&&<img src={config.brandLogo} width="30" height="30" alt={config.brandName}/>}<span className="brandFull">{config.brandName}</span><span className="brandShort" aria-hidden="true">{t.brandShort}</span></a><nav className="desktopNav" aria-label={t.primary}>{links}{signIn}{account}</nav><details className="phoneMenu"><summary>{t.menu}</summary><nav aria-label={t.primary}>{links}{signIn}{account}</nav></details></header></>}
export function SiteFooter({config}:Props){const t=uiStringsFor(config.language);return <footer><div className="wrap foot"><div><b>{config.brandName}</b><p>{config.footerNote}</p></div>{config.footerGroups?.map(g=><div key={g.title}><strong>{g.title}</strong>{g.links.map(a=><a key={a.href} href={a.href}>{a.label}</a>)}</div>)}<a href="https://shipsite.ai">{t.credit}</a></div></footer>}
