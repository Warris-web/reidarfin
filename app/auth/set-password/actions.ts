'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export async function setAccountPassword(formData: FormData) {
  const password = String(formData.get('password') || '');
  const confirmPassword = String(formData.get('confirmPassword') || '');
  const next = String(formData.get('next') || '/');
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';

  if (password.length < 8) {
    redirect('/auth/set-password?error=Your%20password%20must%20be%20at%20least%208%20characters');
  }
  if (password !== confirmPassword) {
    redirect('/auth/set-password?error=The%20passwords%20do%20not%20match');
  }

  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    redirect('/login?error=Your%20invitation%20session%20has%20expired.%20Please%20open%20the%20invitation%20link%20again.');
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    redirect(`/auth/set-password?error=${encodeURIComponent(error.message)}`);
  }

  redirect(safeNext);
}
