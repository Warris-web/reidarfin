'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CheckCircle2, LoaderCircle } from 'lucide-react';

type Distribution = { status: string; amount: number | null; currency: string | null; track: string; allocations: { name: string; role: string; share: number }[] };
const money = (n: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency: (currency || 'usd').toUpperCase() }).format(n);
export default function Success() {
  const [data, setData] = useState<Distribution | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('session_id');
    if (!id) { setError('The payment reference is missing.'); return; }
    fetch(`/api/stripe/session?session_id=${encodeURIComponent(id)}`).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setData(d); }).catch(e => setError(e.message || 'Unable to load payment details.'));
  }, []);
  const isPaid = data?.status === 'paid';
  return <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}><div className="panel" style={{ maxWidth: 650, width: '100%', padding: 32 }}>
    <div className="eyebrow">REIDAR · PAYMENT CONFIRMATION</div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 18 }}><CheckCircle2 size={28} color="#39d6bd"/><h1 style={{ fontSize: 26 }}> {isPaid ? 'Payment received' : data ? 'Payment processing' : 'Confirming payment'} </h1></div>
    {!data && !error ? <p className="panel-note" style={{ marginTop: 16 }}><LoaderCircle size={14} className="spin"/> Retrieving your Stripe payment details…</p> : null}
    {error ? <p className="payment-error">{error}</p> : null}
    {data ? <><p className="subheading" style={{ lineHeight: 1.7, marginTop: 10 }}>{isPaid ? 'Stripe confirmed the collection. The royalty amount has been allocated across the approved contributors below.' : 'Stripe has not marked this collection as paid yet. The allocations below are pending confirmation.'}</p>
      <div className="row" style={{ margin: '22px 0 14px' }}><div><div className="metric-label">TRACK</div><b>{data.track}</b></div><div style={{ textAlign: 'right' }}><div className="metric-label">COLLECTED</div><strong style={{ fontSize: 22 }}>{money((data.amount || 0) / 100, data.currency || 'usd')}</strong></div></div>
      <div className="table-wrap"><table><thead><tr><th>RIGHTS HOLDER</th><th>ROLE</th><th>SHARE</th><th>ALLOCATION</th><th>STATUS</th></tr></thead><tbody>{data.allocations.map((p, i) => { const cents = data.amount || 0; const value = i === data.allocations.length - 1 ? cents - data.allocations.slice(0, -1).reduce((sum, x) => sum + Math.round(cents * x.share / 100), 0) : Math.round(cents * p.share / 100); return <tr key={`${p.name}-${i}`}><td><b>{p.name}</b></td><td>{p.role}</td><td>{p.share}%</td><td><b>{money(value / 100, data.currency || 'usd')}</b></td><td><span className="pill">Allocated</span></td></tr>; })}</tbody></table></div>
      <p className="panel-note" style={{ lineHeight: 1.7, marginTop: 16 }}>This confirms one successful collection and the calculated entitlement for each contributor. Individual bank transfers are not initiated by this Stripe Checkout flow; each settlement must be completed through your payout process and recorded against the payee.</p>
    </> : null}
    <Link href="/" className="btn primary" style={{ display: 'inline-block', textDecoration: 'none', marginTop: 24 }}>Return to workspace</Link>
  </div></main>;
}
