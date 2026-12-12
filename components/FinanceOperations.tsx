'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, ClipboardCheck, FileDown, RefreshCw, ShieldCheck } from 'lucide-react';

type AuditEntry = { id: string; action: string; detail: string; actor: string; time: string };
type Batch = { id: string; payees: number; amount: number; created: string; status: 'Pending approval' | 'Approved' | 'On hold' };
type Recon = { id: string; reference: string; expected: number; received: number; status: 'Matched' | 'Needs review' | 'Unmatched' };
const seedBatches: Batch[] = [
  { id: 'PB-2026-041', payees: 12, amount: 18420, created: 'Dec 10, 2026', status: 'Pending approval' },
  { id: 'PB-2026-040', payees: 4, amount: 8250, created: 'Dec 09, 2026', status: 'Pending approval' },
  { id: 'PB-2026-039', payees: 2, amount: 3180, created: 'Dec 08, 2026', status: 'Approved' },
];
const seedRecon: Recon[] = [
  { id: 'REC-0081', reference: 'STRIPE-PI-9281', expected: 10000, received: 10000, status: 'Matched' },
  { id: 'REC-0080', reference: 'BANK-TRF-4410', expected: 3250, received: 3250, status: 'Matched' },
  { id: 'REC-0079', reference: 'BANK-TRF-4402', expected: 2400, received: 2100, status: 'Needs review' },
  { id: 'REC-0078', reference: 'STRIPE-PI-9260', expected: 1800, received: 0, status: 'Unmatched' },
];
const seedAudit: AuditEntry[] = [
  { id: 'AUD-1042', action: 'Royalty report processed', detail: 'Q4 Spotify statement · 2,418 rows normalized', actor: 'Alex Smith', time: 'Dec 10, 2026 · 10:42' },
  { id: 'AUD-1041', action: 'Rights split validated', detail: 'Midnight in Lagos · allocation reconciles to 100%', actor: 'Jordan Lee', time: 'Dec 10, 2026 · 09:18' },
  { id: 'AUD-1040', action: 'Payment batch created', detail: 'PB-2026-041 · 12 payees · $18,420.00', actor: 'Alex Smith', time: 'Dec 10, 2026 · 08:55' },
];
const fmt = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export default function FinanceOperations({ mode, isDemo = false }: { mode: 'approvals' | 'reconciliation' | 'audit'; isDemo?: boolean }) {
  const [batches, setBatches] = useState(seedBatches);
  const [recon, setRecon] = useState(seedRecon);
  const [audit, setAudit] = useState(seedAudit);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (isDemo) { setReady(true); return; }
    try {
      const b = localStorage.getItem('reidar-payment-batches'); if (b) setBatches(JSON.parse(b));
      const r = localStorage.getItem('reidar-reconciliation'); if (r) setRecon(JSON.parse(r));
      const a = localStorage.getItem('reidar-audit-trail'); if (a) setAudit(JSON.parse(a));
    } catch { /* use the workspace's initial operational records */ }
    setReady(true);
  }, [isDemo]);
  useEffect(() => { if (ready && !isDemo) { localStorage.setItem('reidar-payment-batches', JSON.stringify(batches)); localStorage.setItem('reidar-reconciliation', JSON.stringify(recon)); localStorage.setItem('reidar-audit-trail', JSON.stringify(audit)); } }, [batches, recon, audit, ready, isDemo]);
  function record(action: string, detail: string) {
    const now = new Date();
    setAudit(prev => [{ id: `AUD-${Date.now()}`, action, detail, actor: 'Alex Smith', time: now.toLocaleString() }, ...prev]);
    setNotice(`${action} recorded in the activity trail.`);
  }
  function updateBatch(id: string, status: Batch['status']) {
    if (isDemo) return;
    setBatches(prev => prev.map(b => b.id === id ? { ...b, status } : b));
    record(status === 'Approved' ? 'Payment batch approved' : 'Payment batch placed on hold', `${id} · approval decision by Alex Smith`);
  }
  function updateRecon(id: string, status: Recon['status']) {
    if (isDemo) return;
    setRecon(prev => prev.map(r => r.id === id ? { ...r, status } : r));
    record('Reconciliation status updated', `${id} · ${status}`);
  }
  function exportCsv() {
    const rows = mode === 'reconciliation' ? [['ID','Reference','Expected','Received','Status'], ...recon.map(r => [r.id,r.reference,r.expected,r.received,r.status])] : [['ID','Action','Detail','Actor','Time'], ...audit.map(a => [a.id,a.action,a.detail,a.actor,a.time])];
    const csv = rows.map(row => row.map(v => `"${String(v).replaceAll('"','""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = mode === 'reconciliation' ? 'reidar-reconciliation.csv' : 'reidar-activity-audit.csv'; a.click(); URL.revokeObjectURL(url);
  }
  if (mode === 'approvals') return <div className="panel" style={{ marginTop: 16 }}>
    <div className="row"><div><div className="panel-title">Payment approval queue</div><div className="panel-note">A finance approver must authorize a batch before settlement can proceed.</div></div><span className="pill">{batches.filter(b => b.status === 'Pending approval').length} awaiting review</span></div>
    {notice ? <p className="split-notice" role="status">{notice}</p> : null}
    <div className="table-wrap"><table><thead><tr><th>BATCH</th><th>PAYEES</th><th>AMOUNT</th><th>CREATED</th><th>STATUS</th><th>DECISION</th></tr></thead><tbody>{batches.map(b => <tr key={b.id}><td><b>{b.id}</b></td><td>{b.payees}</td><td>{fmt(b.amount)}</td><td>{b.created}</td><td><span className={b.status === 'Approved' ? 'pill' : 'pill warn'}>{b.status}</span></td><td>{isDemo ? <span className="pill warn">Sample · Read only</span> : b.status === 'Pending approval' ? <div className="row" style={{ gap: 6 }}><button className="btn primary" onClick={() => updateBatch(b.id, 'Approved')}>Approve</button><button className="btn" onClick={() => updateBatch(b.id, 'On hold')}>Hold</button></div> : <button className="btn" onClick={() => updateBatch(b.id, 'Pending approval')}>Reopen</button>}</td></tr>)}</tbody></table></div>
    <div className="split-guard"><ShieldCheck size={15}/><span>Approval records are retained in this browser for this submission. A production deployment should enforce server-side roles, immutable audit records and separation of duties.</span></div>
  </div>;
  if (mode === 'reconciliation') return <div className="panel">
    <div className="row"><div><div className="panel-title">Payment reconciliation</div><div className="panel-note">Compare expected amounts with confirmed collection or settlement references.</div></div><button className="btn" onClick={exportCsv}><FileDown size={14}/> Export CSV</button></div>
    <div className="grid4" style={{ marginTop: 18 }}><div className="mini-card"><div className="metric-label">Matched</div><div className="metric">{recon.filter(r => r.status === 'Matched').length}</div></div><div className="mini-card"><div className="metric-label">Needs review</div><div className="metric">{recon.filter(r => r.status === 'Needs review').length}</div></div><div className="mini-card"><div className="metric-label">Unmatched</div><div className="metric">{recon.filter(r => r.status === 'Unmatched').length}</div></div><div className="mini-card"><div className="metric-label">Variance</div><div className="metric">{fmt(recon.reduce((s,r)=>s + r.expected-r.received,0))}</div></div></div>
    {notice ? <p className="split-notice" role="status">{notice}</p> : null}
    <div className="table-wrap"><table><thead><tr><th>RECORD</th><th>EXTERNAL REFERENCE</th><th>EXPECTED</th><th>RECEIVED</th><th>VARIANCE</th><th>STATUS</th><th>UPDATE</th></tr></thead><tbody>{recon.map(r => <tr key={r.id}><td><b>{r.id}</b></td><td>{r.reference}</td><td>{fmt(r.expected)}</td><td>{fmt(r.received)}</td><td style={{ color: r.expected === r.received ? '#74e3c9' : '#f0c17b' }}>{fmt(r.expected-r.received)}</td><td><span className={r.status === 'Matched' ? 'pill' : 'pill warn'}>{r.status}</span></td><td><select className="input" disabled={isDemo} value={r.status} onChange={e => updateRecon(r.id, e.target.value as Recon['status'])}><option>Matched</option><option>Needs review</option><option>Unmatched</option></select></td></tr>)}</tbody></table></div>
    <div className="split-guard"><RefreshCw size={15}/><span>Reconciliation statuses are operational records, not proof of bank settlement. Match each item to a verified provider or bank reference before closing it.</span></div>
  </div>;
  return <div className="panel">
    <div className="row"><div><div className="panel-title">Activity & audit trail</div><div className="panel-note">Chronological record of important financial and rights-management actions.</div></div><button className="btn" onClick={exportCsv}><FileDown size={14}/> Export audit log</button></div>
    <div className="activity" style={{ marginTop: 18 }}><ClipboardCheck size={16} color="#39d6bd"/><div><b>Audit coverage</b><p className="panel-note">Rights validation, payment decisions and reconciliation updates are recorded with an actor and timestamp.</p></div></div>
    {audit.map(a => <div className="activity" key={a.id}><div className="dot"/><div style={{ flex: 1 }}><b>{a.action}</b><p className="panel-note">{a.detail}</p><span className="muted">{a.id} · {a.actor} · {a.time}</span></div></div>)}
    <div className="split-guard"><CircleAlert size={15}/><span>This browser-based audit trail is suitable for the interactive submission. Production financial records should be written server-side to append-only storage with tenant isolation and role checks.</span></div>
  </div>;
}
