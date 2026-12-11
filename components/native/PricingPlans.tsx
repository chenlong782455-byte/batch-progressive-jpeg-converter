'use client';
import {useState} from 'react';
import type {PageSection} from '@/lib/content';
import {renderCopy} from './Copy';
import type {UiStrings} from '@/lib/ui-strings';
import LiveProof from './LiveProof';
export default function PricingPlans({section,t}:{section:PageSection;t:UiStrings}){
 const [annual,setAnnual]=useState(false);const plans=section.items??[];const free=plans[0],paid=plans[1];
 return <div className="pricing-deck"><div className="billing-switch" role="group" aria-label={t.billingPeriod}><button type="button" aria-pressed={!annual} onClick={()=>setAnnual(false)}>{t.monthly}</button><button type="button" aria-pressed={annual} onClick={()=>setAnnual(true)}>{t.yearly} <span>{t.save19}</span></button></div><div className="plan-grid">
 <article className="plan-card free-plan"><h3>{free?.title}</h3><div className="price"><strong>$0</strong><span>{t.forever}</span></div><p>{renderCopy(free?.body??'')}</p><a className="secondary-button" href="/#tool">{t.useFree}</a><p className="plan-note">{t.noAccount}</p></article>
 <article className="plan-card paid-plan"><h3>{paid?.title}</h3><div className="price"><strong>{annual?'$3.25':'$4'}</strong><span>{t.perMonth}</span></div>{annual?<p className="billing-detail">{t.recommended}. {t.billed39} · {t.save9}</p>:<p className="billing-detail">{t.recommended}. {t.monthToMonth}</p>}<p>{renderCopy(paid?.body??'')}</p><p className="coming">{t.comingSoon}</p><LiveProof label={t.liveResults} className="plan-note" /><p className="plan-note">{t.cancelAnytime}</p></article>
 </div></div>
}