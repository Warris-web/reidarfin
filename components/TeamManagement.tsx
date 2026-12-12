'use client';
import { useState, useTransition, type FormEvent } from 'react';
import { Copy, Mail, ShieldCheck, Users } from 'lucide-react';
import { inviteMember } from '@/app/team/actions';

type Member = { id: string; name: string; email: string; role: string; status: string };
export default function TeamManagement({ organisationId, members }: { organisationId: string; members: Member[] }) {
  const [result, setResult] = useState<{ ok: boolean; message: string; inviteUrl?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('artist');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(); data.set('organisationId', organisationId); data.set('email', email); data.set('role', role);
    startTransition(async () => { const response = await inviteMember(data); setResult(response); if (response.ok && response.emailed) setEmail(''); });
  }
  return <div className="team-stack">
    <div className="grid4"><div className="panel"><div className="metric-label">Team members</div><div className="metric">{members.length}</div><div className="panel-note">People with workspace access</div></div><div className="panel"><div className="metric-label">Active accounts</div><div className="metric">{members.filter(m=>m.status==='active').length}</div><div className="panel-note">Verified organisation access</div></div></div>
    <div className="grid2"><div className="panel"><div className="panel-title">Invite someone to REIDAR</div><p className="panel-note">Each person uses their own email and password. Access is limited by the role you assign.</p>
      <form className="auth-form" onSubmit={submit}><label>Email address<input className="input" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="artist@example.com" required/></label><label>Workspace role<select className="input" value={role} onChange={e=>setRole(e.target.value)}><option value="artist">Artist</option><option value="producer">Producer</option><option value="songwriter">Songwriter</option><option value="contributor">Contributor</option><option value="accountant">Accountant</option><option value="finance_manager">Finance manager</option><option value="rights_manager">Rights manager</option><option value="reviewer">Reviewer</option><option value="developer">Developer</option><option value="org_admin">Organisation admin</option></select></label><button className="btn primary" type="submit" disabled={pending}><Mail size={14} style={{display:'inline',marginRight:7}}/>{pending?'Sending invitation…':'Send invitation'}</button></form>
      {result?<div className={result.ok?'auth-success':'auth-alert'}>{result.message}{result.inviteUrl?<div style={{display:'flex',gap:8,alignItems:'center',marginTop:10,flexWrap:'wrap'}}><button type="button" className="btn" onClick={()=>navigator.clipboard.writeText(result.inviteUrl!)}><Copy size={13} style={{display:'inline',marginRight:6}}/>Copy secure invite link</button><span className="panel-note">Link expires after 7 days.</span></div>:null}</div>:null}
    </div><div className="panel"><div className="panel-title">Access controls</div><div className="activity"><ShieldCheck size={16} color="#39d6bd"/><div><b>Individual accounts</b><p className="panel-note">No shared passwords. Every team member has a separate login.</p></div></div><div className="activity"><Users size={16} color="#39d6bd"/><div><b>Role-based access</b><p className="panel-note">Members only see the areas permitted by their workspace role.</p></div></div><div className="activity"><ShieldCheck size={16} color="#39d6bd"/><div><b>Organisation-level isolation</b><p className="panel-note">Database policies keep each organisation's records separated.</p></div></div></div></div>
    <div className="panel"><div className="row"><div><div className="panel-title">Workspace members</div><div className="panel-note">People who currently belong to this organisation</div></div><span className="pill">{members.length} accounts</span></div><div className="table-wrap"><table><thead><tr><th>NAME</th><th>EMAIL</th><th>ROLE</th><th>STATUS</th></tr></thead><tbody>{members.map(member=><tr key={member.id}><td><b>{member.name || 'REIDAR member'}</b></td><td>{member.email}</td><td style={{textTransform:'capitalize'}}>{member.role.replaceAll('_',' ')}</td><td><span className={member.status==='active'?'pill':'pill warn'}>{member.status}</span></td></tr>)}</tbody></table></div></div>
  </div>;
}
