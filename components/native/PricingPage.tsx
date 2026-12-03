import type {NativeRouteProps} from './registry';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {Passage,renderCopy} from './Copy';
import PricingPlans from './PricingPlans';
import {uiStringsFor} from '@/lib/ui-strings';
export default function PricingPage({content,config,route}:NativeRouteProps){
  const t=uiStringsFor(config.language);
  const plans=content.sections.find(s=>s.id==='plans');
  const table=content.sections.find(s=>s.table);
  return <><SiteHeader config={config} path={route.path}/><main id="main-content" className="paper-page pricing-page wrap"><header className="inner-hero pricing-hero"><div><h1>{content.h1}</h1><p className="lede">{renderCopy(content.heroText)}</p></div></header>{plans&&<section id="plans" className="plans-section" aria-label={plans.title}><PricingPlans section={plans} t={t}/></section>}{table?.table&&(()=>{const spec=table.table;return <section id="comparison" className="comparison"><h2>{table.title}</h2><p>{renderCopy(table.body)}</p><div className="table-scroll price-comparison"><table><thead><tr>{spec.columns.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead><tbody>{spec.rows.map((row,i)=><tr key={i}>{row.cells.map((cell,j)=>j===0?<th scope="row" key={j}>{renderCopy(cell)}</th>:<td key={j} data-label={spec.columns[j]}>{renderCopy(cell)}</td>)}</tr>)}</tbody></table></div>{table.table.lastCheckedAt&&<p className="table-note">{t.checked}<time dateTime={table.table.lastCheckedAt}>{table.table.lastCheckedAt}</time></p>}</section>;})()}{content.sections.filter(s=>s.id!=='plans'&&!s.table).map(s=><section className="pricing-extra" id={s.id} key={s.id}><Passage section={s}/></section>)}{content.faq?.length?<section className="questions"><h2>{t.questionsTitle}</h2>{content.faq.map(q=><details key={q.question}><summary>{renderCopy(q.question)}</summary><p>{renderCopy(q.answer)}</p></details>)}</section>:null}</main><SiteFooter config={config}/></>;
}
