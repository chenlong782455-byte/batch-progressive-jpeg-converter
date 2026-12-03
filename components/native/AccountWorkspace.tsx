"use client";
import {uiStringsFor} from '@/lib/ui-strings';

export default function AccountWorkspace(){
  const t=uiStringsFor('en');
  return (
    <section className="account-card" aria-labelledby="account-title">
      <h2 id="account-title">{t.yourWorkspace}</h2>
      <p className="coming">{t.comingSoon}</p>
      <p className="plan-note">{t.accountUnavailable}</p>
    </section>
  );
}
