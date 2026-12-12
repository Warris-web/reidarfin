'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CreditCard, LoaderCircle, ShieldCheck } from 'lucide-react';

type Payee = { name: string; role: string; share: number };
type StoredSplit = { track: string; status: string; contributors: { name: string; role: string; share: number }[] };
const initialPayees: Payee[] = [
  { name: 'Nia Sol', role: 'Primary artist', share: 50 },
  { name: 'Dami Keys', role: 'Producer', share: 30 },
  { name: 'Tola James', role: 'Songwriter', share: 20 },
];
const fmt = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export default function PaymentDistribution({ isDemo = false }: { isDemo?: boolean }) {
  const [payees, setPayees] = useState(initialPayees);
  const [track, setTrack] = useState('Midnight in Lagos');
  useEffect(() => {
    if (isDemo) return;
    try {
      const stored = JSON.parse(localStorage.getItem('reidar-rights-splits') || '[]') as StoredSplit[];
      const selectedTrack = localStorage.getItem('reidar-selected-track');
      const approved = stored.find(s => s.track === selectedTrack && s.status === 'Validated' && s.contributors?.length) || stored.find(s => s.status === 'Validated' && s.contributors?.length);
      if (approved) { setTrack(approved.track); setPayees(approved.contributors.map(c => ({ name: c.name, role: c.role, share: Number(c.share) }))); }
    } catch { /* retain the initialized rights schedule */ }
  }, [isDemo]);
  const [amount, setAmount] = useState('10000');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [settled, setSettled] = useState<string[]>([]);
  const [batchApproved, setBatchApproved] = useState(false);
  const [reference, setReference] = useState<Record<string, string>>({});
  const [storageReady, setStorageReady] = useState(false);
  useEffect(() => { if (isDemo) { setStorageReady(true); return; } try { const s = JSON.parse(localStorage.getItem('reidar-settlements') || '{}'); setSettled(s.settled || []); setReference(s.reference || {}); setBatchApproved(Boolean(s.batchApproved)); } catch { /* use initial state */ } setStorageReady(true); }, []);
  useEffect(() => { if (storageReady && !isDemo) localStorage.setItem('reidar-settlements', JSON.stringify({ settled, reference, batchApproved })); }, [settled, reference, batchApproved, storageReady, isDemo]);
  const totalShare = payees.reduce((sum, p) => sum + p.share, 0);
  const cents = Math.round(Math.max(0, Number(amount) || 0) * 100);
  const allocations = useMemo(() => {
    let assigned = 0;
    return payees.map((p, i) => {
      const value = i === payees.length - 1 ? cents - assigned : Math.round(cents * p.share / 100);
      assigned += value;
      return { ...p, amount: value / 100 };
    });
  }, [payees, cents]);

  function approveBatch() {
    if (isDemo) return;
    setBatchApproved(true);
    try { const existing = JSON.parse(localStorage.getItem('reidar-audit-trail') || '[]'); localStorage.setItem('reidar-audit-trail', JSON.stringify([{ id: `AUD-${Date.now()}`, action: 'Payment batch approved', detail: `${track} · ${fmt(cents / 100)} · finance authorization`, actor: 'Alex Smith', time: new Date().toLocaleString() }, ...existing])); } catch { /* approval remains available in the current session */ }
  }
  async function fundBatch() {
    if (isDemo) { setError('Live payments are disabled in demo mode.'); return; }
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/stripe/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: cents, currency: 'usd', track, allocations: payees, approved: batchApproved }),
      });
      const data = await response.json();
      if (!response.ok || !data.url) throw new Error(data.error || 'Unable to start Stripe Checkout.');
      window.location.assign(data.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Payment could not be started.');
      setLoading(false);
    }
  }

  return <div className="panel" style={{ marginTop: 16 }}>
    <div className="row"><div><div className="panel-title">Royalty distribution</div><div className="panel-note">{track} · One collection through Stripe, with each contributor’s entitlement calculated from the approved split.</div></div>{isDemo?<span className="pill warn">DEMO · NO REAL PAYMENT</span>:null}<span className={batchApproved ? 'pill' : 'pill warn'}>{batchApproved ? 'Approved · ' : 'Awaiting approval · '}{totalShare.toFixed(0)}% allocated</span></div>
    <div className="split-calc" style={{ marginTop: 18 }}>
      <div><label className="metric-label" htmlFor="distribution-amount">ROYALTY COLLECTION (USD)</label><input id="distribution-amount" className="input" type="number" min="1" step="0.01" value={amount} readOnly={isDemo} onChange={e => { setAmount(e.target.value); setBatchApproved(false); }} /></div>
      <div className="calc-result"><span className="metric-label">TOTAL COLLECTION</span><strong>{fmt(cents / 100)}</strong></div>
    </div>
    <div className="table-wrap"><table><thead><tr><th>CONTRIBUTOR</th><th>ROLE</th><th>SHARE</th><th>ALLOCATED AMOUNT</th><th>STATUS</th><th>SETTLEMENT REFERENCE</th>{!isDemo?<th>ACTION</th>:null}</tr></thead><tbody>
      {allocations.map(p => <tr key={p.name}><td><b>{p.name}</b></td><td>{p.role}</td><td>{p.share}%</td><td><b>{fmt(p.amount)}</b></td><td><span className={settled.includes(p.name) ? 'pill' : 'pill warn'}>{settled.includes(p.name) ? 'Settled' : 'Awaiting settlement'}</span></td><td><input className="input" style={{minWidth:130,padding:7}} placeholder="Bank reference" value={isDemo ? 'Sample reference' : reference[p.name] || ''} readOnly={isDemo} onChange={e=>setReference(prev=>({...prev,[p.name]:e.target.value}))}/></td>{!isDemo?<td><button className="btn" disabled={!reference[p.name]?.trim() && !settled.includes(p.name)} onClick={() => { const next = settled.includes(p.name) ? settled.filter(n => n !== p.name) : [...settled, p.name]; setSettled(next); try { const existing = JSON.parse(localStorage.getItem('reidar-audit-trail') || '[]'); localStorage.setItem('reidar-audit-trail', JSON.stringify([{ id: `AUD-${Date.now()}`, action: settled.includes(p.name) ? 'Settlement status reopened' : 'Contributor settlement recorded', detail: `${track} · ${p.name} · ${fmt(p.amount)} · ${reference[p.name] || 'Reference not supplied'}`, actor: 'Alex Smith', time: new Date().toLocaleString() }, ...existing])); } catch { /* settlement remains available in the current session */ } }}>{settled.includes(p.name) ? 'Reopen' : 'Confirm settlement'}</button></td>:null}</tr>)}
    </tbody></table></div>
    <div className="row" style={{ marginTop: 18, alignItems: 'center' }}><div className="panel-note" style={{ maxWidth: 490, lineHeight: 1.7 }}><ShieldCheck size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />A single Stripe payment funds the batch. REIDAR records the contributor allocations individually; bank settlement is tracked per payee.</div>{!isDemo?<><button className="btn" onClick={approveBatch} disabled={batchApproved || totalShare !== 100}>{batchApproved ? 'Batch approved' : 'Approve batch'}</button><button className="btn primary" onClick={fundBatch} disabled={!batchApproved || loading || cents < 100 || totalShare !== 100}>{loading ? <><LoaderCircle size={14} className="spin"/> Connecting…</> : <><CreditCard size={14}/> Collect with Stripe <ArrowRight size={14}/></>}</button></>:<span className="panel-note">Demo controls are read-only. No approval or payment can be submitted.</span>}</div>
    {error ? <p className="payment-error" role="alert">{error}</p> : null}
    <p className="panel-note" style={{ marginTop: 12 }}>Settlement controls record a verified external bank transfer; they do not initiate a transfer. No contributor needs an individual Stripe account for this collection flow. Direct automated transfers to their bank accounts require a payout rail such as Stripe Connect; this workspace records each payee’s allocation and settlement status separately.</p>
  </div>;
}
