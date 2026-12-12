import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { setAccountPassword } from '../set-password/actions';

type Props = { searchParams: Promise<{ error?: string }> };

export default async function ResetPasswordPage({ searchParams }: Props) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login?error=Your%20password%20reset%20session%20has%20expired.%20Request%20a%20new%20link.');
  return (
    <main className="auth-shell">
      <section className="auth-brand"><div className="brand">REIDAR</div><div className="brand-sub">MUSIC FINANCIAL INFRASTRUCTURE</div><div className="auth-copy"><div className="eyebrow">ACCOUNT SECURITY</div><h1>Secure access.<br />On your terms.</h1><p>Choose a new password for your REIDAR account.</p></div><div className="auth-foot">REIDAR · FINANCIAL INFRASTRUCTURE FOR MUSIC</div></section>
      <section className="auth-main"><div className="auth-card"><div className="eyebrow">PASSWORD RESET</div><h2>Choose a new password</h2><p className="panel-note">Resetting password for {user.email}.</p>{params.error ? <div className="auth-alert">{params.error}</div> : null}<form action={setAccountPassword} className="auth-form"><input type="hidden" name="next" value="/"/><label>New password<input className="input" type="password" name="password" minLength={8} required autoComplete="new-password"/></label><label>Confirm new password<input className="input" type="password" name="confirmPassword" minLength={8} required autoComplete="new-password"/></label><button className="btn primary auth-submit" type="submit">Update password and continue</button></form></div></section>
    </main>
  );
}
