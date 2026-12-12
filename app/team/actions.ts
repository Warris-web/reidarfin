'use server';

import { createHash, randomBytes } from 'crypto';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { DEMO_COOKIE, verifyDemoToken } from '@/lib/demo-session';

export type InviteResult = { ok: boolean; message: string; inviteUrl?: string; emailed?: boolean };

export async function inviteMember(formData: FormData): Promise<InviteResult> {
  const cookieStore = await cookies();
  if (await verifyDemoToken(cookieStore.get(DEMO_COOKIE)?.value)) return { ok: false, message: 'Team invitations are disabled in the REIDAR demo environment.' };
  const organisationId = String(formData.get('organisationId') || '');
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const role = String(formData.get('role') || 'contributor');
  const allowedRoles = ['org_admin','finance_manager','accountant','rights_manager','reviewer','artist','producer','songwriter','contributor','developer'];
  if (!organisationId || !email || !email.includes('@') || !allowedRoles.includes(role)) return { ok: false, message: 'Enter a valid email and access role.' };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: 'Sign in again before inviting a team member.' };
  const { data: membership } = await supabase.from('organisation_members').select('role').eq('organisation_id', organisationId).eq('user_id', user.id).eq('status','active').maybeSingle();
  if (!membership || !['org_owner','org_admin'].includes(membership.role)) return { ok: false, message: 'Only organisation owners and admins can invite team members.' };

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return { ok: false, message: 'Add SUPABASE_SERVICE_ROLE_KEY to enable secure invitations.' };
  const admin = createSupabaseAdmin(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const token = randomBytes(32).toString('hex');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const serviceKeyParts = serviceKey.split('.');
let keyRole = 'not-a-JWT';

try {
  if (serviceKeyParts.length === 3) {
    const payload = JSON.parse(
      Buffer.from(serviceKeyParts[1], 'base64url').toString()
    );
    keyRole = payload.role || 'role-not-found';
  }
} catch {
  keyRole = 'unable-to-decode';
}

console.log('[REIDAR INVITATION DIAGNOSTICS]', {
  project: new URL(url).hostname,
  keyRole,
  keyPrefix: serviceKey.startsWith('sb_secret_')
    ? 'new-secret-key'
    : serviceKey.startsWith('eyJ')
      ? 'JWT-key'
      : 'unknown',
  organisationId,
  authenticatedUserId: user.id,
});

const { error: insertError } = await admin
  .from('organisation_invitations')
  .insert({
    organisation_id: organisationId,
    email,
    role,
    token_hash: tokenHash,
    invited_by: user.id
  });

if (insertError) {
  console.error('[REIDAR INVITATION INSERT FAILED]', {
    message: insertError.message,
    code: insertError.code,
    details: insertError.details,
    hint: insertError.hint,
  });

  return {
    ok: false,
    message: insertError.message
  };
}
 

  const origin = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const inviteUrl = `${origin}/auth/accept-invite?token=${token}`;
  const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: inviteUrl });
  if (!inviteError) return { ok: true, message: `Invitation email sent to ${email}.`, emailed: true };
  if (/already been registered|already registered|already exists/i.test(inviteError.message)) {
    return { ok: true, message: `${email} already has a REIDAR account. Share the secure invitation link with them.`, inviteUrl, emailed: false };
  }
  return { ok: false, message: `Invitation saved, but Supabase could not send the email: ${inviteError.message}`, inviteUrl, emailed: false };
}
