'use client';
import {useState} from 'react';
import type {PageSection} from '@/lib/content';
import {renderCopy} from './Copy';
import {uiStrings, type UiStrings} from '@/lib/ui-strings';
import TrustLine from '@/components/TrustLine';
// The paid card leads with the entry offer button; the annual plan appears only
// as the beside-comparison line (annual: $39/yr · save $9). No billing toggle.
export default function PricingPlans({section,t}:{section:PageSection;t:UiStrings}){
 const [notice,setNotice]=useState<'none'|'soon'>('none');
 const plans=section.items??[];const free=plans[0],paid=plans[1];
 return <div className="pricing-deck"><div className="plan-grid">
 <article className="plan-card free-plan"><h3>{free?.title}</h3><div className="price"><strong>$0</strong><span>{t.forever}</span></div><p>{renderCopy(free?.body??'')}</p><a className="secondary-button" href="/#tool">{t.useFree}</a><p className="plan-note">{t.noAccount}</p><TrustLine/></article>
 <article className="plan-card paid-plan" data-shipsite-paywall data-shipsite-moment="page" data-shipsite-offer="workspace"><h3>{paid?.title}</h3><div className="price"><strong>$4</strong><span>{t.perMonth}</span></div><button type="button" className="primary-button" data-shipsite-cta onClick={()=>setNotice('soon')}>{uiStrings.entryOffer}</button><p className="billing-detail">{uiStrings.annualLine}</p><p>{renderCopy(paid?.body??'')}</p><p className="plan-note">{uiStrings.refundTerms}</p>{notice==='soon'&&<p className="coming">{t.checkoutFailed}</p>}</article>
 </div></div>
}
