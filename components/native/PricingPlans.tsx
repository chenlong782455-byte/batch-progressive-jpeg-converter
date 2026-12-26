'use client';
import {useEffect,useState} from 'react';
import type {PageSection} from '@/lib/content';
import {renderCopy} from './Copy';
import type {UiStrings} from '@/lib/ui-strings';
export default function PricingPlans({section,t}:{section:PageSection;t:UiStrings}){
 const [annual,setAnnual]=useState(false);const plans=section.items??[];const free=plans[0],paid=plans[1];
 const [tiers,setTiers]=useState<Record<string,{limits:Record<string,number>}>>({});
 useEffect(()=>{
   const controller=new AbortController();
   fetch('/api/pay/plan',{signal:controller.signal,cache:'no-store'})
     .then(response=>response.ok?response.json():null)
     .then(data=>setTiers(data?.plans??{})).catch(()=>{});
   return ()=>controller.abort();
 },[]);
 const limits=tiers[annual?'workspace-annual':'workspace']?.limits;
 const fields=['saved_presets','new_delivery_records_per_month','retained_delivery_records','seats'];
 let index=0;
 const description=paid?.body.replace(/: \d+/g,()=>`: ${limits?.[fields[index++]]??'…'}`)??'';
 return <div className="pricing-deck"><div className="billing-switch" role="group" aria-label={t.billingPeriod}><button type="button" aria-pressed={!annual} onClick={()=>setAnnual(false)}>{t.monthly}</button><button type="button" aria-pressed={annual} onClick={()=>setAnnual(true)}>{t.yearly} <span>{t.save19}</span></button></div><div className="plan-grid">
 <article className="plan-card free-plan"><h3>{free?.title}</h3><div className="price"><strong>$0</strong><span>{t.forever}</span></div><p>{renderCopy(free?.body??'')}</p><a className="secondary-button" href="/#tool">{t.useFree}</a><p className="plan-note">{t.noAccount}</p></article>
 <article className="plan-card paid-plan"><h3>{paid?.title}</h3><div className="price"><strong>{annual?'$3.25':'$4'}</strong><span>{t.perMonth}</span></div><p className="billing-detail">{t.recommended}. {annual?'Billed once a year.':t.monthToMonth}</p><p>{renderCopy(description)}</p><p className="plan-actions"><a className="primary-button" href="/api/pay/checkout?plan=workspace" data-shipsite-checkout data-product="workspace" hidden={annual}>{t.checkoutMonthly}</a><a className="primary-button" href="/api/pay/checkout?plan=workspace-annual" data-shipsite-checkout data-product="workspace-annual" hidden={!annual}>{t.checkoutYearly}</a></p><p className="plan-note">{t.cancelAnytime} <a href="/api/pay/portal" data-shipsite-billing-portal="">{t.manageOrCancel}</a></p></article>
 </div></div>
}