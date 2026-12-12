import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { setAccountPassword } from './actions';

type Props = { searchParams: Promise<{ error?: string; next?: string }> };

export default async function SetPasswordPage({ searchParams }: Props) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect('/login?error=Your%20invitation%20session%20has%20expired.%20Please%20open%20the%20invitation%20link%20again.');

  const next = params.next || '/';
  return (
    <main className="auth-shell">
      <section className="auth-brand">
        <div className="brand">REIDAR</div>
        <div className="brand-sub">MUSIC FINANCIAL INFRASTRUCTURE</div>
        <div className="auth-copy">
          <div className="eyebrow">YOUR ACCOUNT, YOUR ACCESS</div>
          <h1>One account.<br />Your workspace.<br /><span>Your control.</span></h1>
          <p>Set a password to finish activating your REIDAR account.</p>
        </div>
        <div className="auth-foot">REIDAR · FINANCIAL INFRASTRUCTURE FOR MUSIC</div>
      </section>
      <section className="auth-main">
        <div className="auth-card">
          <div className="eyebrow">INVITATION ACCEPTED</div>
          <h2>Create your password</h2>
          <p className="panel-note">Your email has been verified and your organisation access has been activated. Choose a password to sign in next time.</p>
          <p className="panel-note"><strong>Account:</strong> {user.email}</p>
          {params.error ? <div className="auth-alert">{params.error}</div> : null}
          <form action={setAccountPassword} className="auth-form">
            <input type="hidden" name="next" value={next} />
            <label>Password<input className="input" type="password" name="password" minLength={8} placeholder="At least 8 characters" required autoComplete="new-password" /></label>
            <label>Confirm password<input className="input" type="password" name="confirmPassword" minLength={8} placeholder="Enter the password again" required autoComplete="new-password" /></label>
            <button className="btn primary auth-submit" type="submit">Set password and continue</button>
          </form>
        </div>
      </section>
    </main>
  );
}
