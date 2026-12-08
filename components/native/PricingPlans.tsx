'use client';
import {useEffect,useState} from 'react';
import type {PageSection} from '@/lib/content';
import {renderCopy} from './Copy';
import type {UiStrings} from '@/lib/ui-strings';
import {Checkout} from '@/components/Paywall';
import type {PaywallOffer} from '@/components/Paywall';
import {trackPriceView} from '@/lib/events';

// The pricing contract's entry offer ($4/month workspace) leads the paid call
// to action here; the yearly price stays beside it as comparison only.
const ENTRY_OFFER = { id: 'workspace-entry', tierId: 'workspace', href: '/api/pay/checkout?plan=workspace' };

export default function PricingPlans({section,t}:{section:PageSection;t:UiStrings}){
 const [annual,setAnnual]=useState(false);const plans=section.items??[];const free=plans[0],paid=plans[1];
 const entryOffer:PaywallOffer={id:ENTRY_OFFER.id,tierId:ENTRY_OFFER.tierId,button:t.offerButton,terms:null,href:ENTRY_OFFER.href};
 useEffect(()=>{trackPriceView({moment:'page',offer_id:entryOffer.id});},[entryOffer.id]);
 return <div className="pricing-deck"><div className="billing-switch" role="group" aria-label={t.billingPeriod}><button type="button" aria-pressed={!annual} onClick={()=>setAnnual(false)}>{t.monthly}</button><button type="button" aria-pressed={annual} onClick={()=>setAnnual(true)}>{t.yearly} <span>{t.save19}</span></button></div><div className="plan-grid">
 <article className="plan-card free-plan"><h3>{free?.title}</h3><div className="price"><strong>$0</strong><span>{t.forever}</span></div><p>{renderCopy(free?.body??'')}</p><a className="secondary-button" href="/#tool">{t.useFree}</a><p className="plan-note">{t.noAccount}</p></article>
 <article className="plan-card paid-plan"><h3>{paid?.title}</h3><div className="price"><strong>{annual?'$3.25':'$4'}</strong><span>{t.perMonth}</span></div>{annual?<p className="billing-detail">{t.recommended}. {t.billed39} · {t.save9}</p>:<p className="billing-detail">{t.recommended}. {t.monthToMonth}</p>}<p>{renderCopy(paid?.body??'')}</p><Checkout moment="page" offer={entryOffer} marks={{}}/><p className="plan-note">{t.cancelAnytime}</p></article>
 </div></div>
}
