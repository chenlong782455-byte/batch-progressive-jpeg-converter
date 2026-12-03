"use client";
import {uiStringsFor} from '@/lib/ui-strings';

export default function CheckoutHandoff(){
  const t=uiStringsFor('en');
  return (
    <section className="checkout-card" aria-labelledby="checkout-title">
      <h2 id="checkout-title">{t.comingSoon}</h2>
      <p className="coming">{t.comingSoon}</p>
    </section>
  );
}
