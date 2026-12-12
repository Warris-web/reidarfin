import { createHash } from 'crypto';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const token = requestUrl.searchParams.get('token');
  const code = requestUrl.searchParams.get('code');
  const origin = requestUrl.origin;
  const supabase = await createClient();

  // Supabase invite links return an auth code to the redirect URL.
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const login = new URL('/login', origin);
      login.searchParams.set('error', 'Your invitation link could not be verified. Request a new invitation.');
      return NextResponse.redirect(login);
    }
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    const login = new URL('/login', origin);
    login.searchParams.set('next', `/auth/accept-invite?token=${encodeURIComponent(token || '')}`);
    login.searchParams.set('message', 'Sign in with the email address that received the invitation.');
    return NextResponse.redirect(login);
  }

  if (!token || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.redirect(new URL('/login?error=Invalid%20invitation%20link', origin));
  }

  const admin = createSupabaseAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const { data: invitation, error: invitationError } = await admin
    .from('organisation_invitations')
    .select('*')
    .eq('token_hash', tokenHash)
    .is('accepted_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  if (invitationError || !invitation || invitation.email.toLowerCase() !== (user.email || '').toLowerCase()) {
    return NextResponse.redirect(new URL('/login?error=This%20invitation%20is%20invalid%2C%20expired%20or%20belongs%20to%20another%20email', origin));
  }

  const { error: memberError } = await admin.from('organisation_members').upsert({
    organisation_id: invitation.organisation_id,
    user_id: user.id,
    role: invitation.role,
    status: 'active',
    invited_by: invitation.invited_by,
  }, { onConflict: 'organisation_id,user_id' });

  if (memberError) {
    console.error('[REIDAR INVITE ACCEPTANCE] Membership upsert failed:', memberError.message);
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent('Your account was verified, but we could not add it to the organisation. Please contact the organisation administrator.')}`, origin));
  }

  await admin.from('contributors').update({ user_id: user.id })
    .eq('organisation_id', invitation.organisation_id)
    .ilike('email', user.email || '');
  await admin.from('organisation_invitations').update({ accepted_at: new Date().toISOString() }).eq('id', invitation.id);

  // Invite-created users must choose a password before they can use email/password login.
  const setPassword = new URL('/auth/set-password', origin);
  setPassword.searchParams.set('next', '/');
  return NextResponse.redirect(setPassword);
}
