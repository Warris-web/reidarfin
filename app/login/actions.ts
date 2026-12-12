'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { DEMO_COOKIE } from '@/lib/demo-session';

export async function signIn(formData: FormData) {
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const password = String(formData.get('password') || '');
  if (!email || !password) redirect('/login?error=Enter%20your%20email%20and%20password');
  let supabase: Awaited<ReturnType<typeof createClient>>;
  try { supabase = await createClient(); } catch { redirect('/login?setup=required'); }
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect(`/login?error=${encodeURIComponent(error.message)}`);
  const next = String(formData.get('next') || '/');
  redirect(next.startsWith('/') && !next.startsWith('//') ? next : '/');
}

export async function signUp(formData: FormData) {
  const fullName = String(formData.get('fullName') || '').trim();
  const organisationName = String(formData.get('organisationName') || '').trim();
  const organisationType = String(formData.get('organisationType') || 'label');
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const password = String(formData.get('password') || '');
  if (!fullName || !organisationName || !email || password.length < 8) redirect('/login?error=Complete%20all%20fields%20and%20use%20an%208-character%20password');
  let supabase: Awaited<ReturnType<typeof createClient>>;
  try { supabase = await createClient(); } catch { redirect('/login?setup=required'); }
  const origin = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const { data, error } = await supabase.auth.signUp({
    email, password,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=/`,
      data: { full_name: fullName, organisation_name: organisationName, organisation_type: organisationType },
    },
  });
  if (error) redirect(`/login?error=${encodeURIComponent(error.message)}`);
  if (data.session) redirect('/');
  redirect('/login?message=Check%20your%20email%20to%20verify%20your%20account%20before%20signing%20in');
}

export async function signOut() {
  const jar = await cookies();
  jar.delete(DEMO_COOKIE);
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect('/login');
}

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get('email') || '').trim().toLowerCase();
  if (!email) redirect('/login?error=Enter%20your%20email%20address%20to%20reset%20your%20password');
  const supabase = await createClient();
  const origin = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/auth/reset-password`,
  });
  if (error) redirect(`/login?error=${encodeURIComponent(error.message)}`);
  redirect('/login?message=If%20an%20account%20exists%20for%20that%20email%2C%20a%20password%20reset%20link%20has%20been%20sent');
}
