import { redirect } from 'next/navigation';
import WorkspaceDashboard from '@/components/WorkspaceDashboard';
import { createClient } from '@/lib/supabase/server';
import { signOut } from '@/app/login/actions';
import { cookies } from 'next/headers';
import { DEMO_COOKIE, verifyDemoToken } from '@/lib/demo-session';

export default async function HomePage() {
  const cookieStore = await cookies();
  const demo = await verifyDemoToken(cookieStore.get(DEMO_COOKIE)?.value);
  if (demo) return <WorkspaceDashboard userName={demo.name} userEmail={demo.email} role={demo.role} organisationName={demo.organisation} organisationId={`demo-${demo.roleKey}`} members={[]} onSignOut={signOut} isDemo />;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) redirect('/login?setup=required');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: membership } = await supabase
    .from('organisation_members')
    .select('organisation_id, role, organisations(name)')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  const orgValue = membership?.organisations as unknown as { name?: string } | null;
  const organisationId = membership?.organisation_id || '';
  const { data: memberData } = organisationId ? await supabase.from('organisation_members').select('id,user_id,role,status').eq('organisation_id', organisationId).order('created_at', { ascending: true }) : { data: [] };
  const memberRows = (memberData || []) as { id: string; user_id: string; role: string; status: string }[];
  const memberIds = memberRows.map(row => row.user_id);
  const { data: profileData } = memberIds.length ? await supabase.from('profiles').select('id,full_name,email').in('id', memberIds) : { data: [] };
  const profileRows = (profileData || []) as { id: string; full_name: string; email: string | null }[];
  const profileById = new Map<string, { name: string; email: string }>(profileRows.map(profile => [profile.id, { name: profile.full_name, email: profile.email || '' }]));
  const fullName = String(user.user_metadata?.full_name || user.email?.split('@')[0] || 'REIDAR user');
  const membersWithEmail = (memberRows || []).map(row => ({ id: row.id, name: profileById.get(row.user_id)?.name || '', email: profileById.get(row.user_id)?.email || '', role: row.role, status: row.status }));
  return <WorkspaceDashboard userName={fullName} userEmail={user.email || ''} role={membership?.role || 'contributor'} organisationName={orgValue?.name || 'Personal workspace'} organisationId={organisationId} members={membersWithEmail} onSignOut={signOut} />;
}
