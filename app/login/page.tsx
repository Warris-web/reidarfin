import { signIn, signUp, requestPasswordReset } from './actions';
import { startDemo } from './demo-actions';
import { DEMO_ROLES } from '@/lib/demo-session';

type Props = { searchParams: Promise<{ error?: string; message?: string; setup?: string; next?: string; demoError?: string }> };
export default async function LoginPage({ searchParams }: Props) {
  const params = await searchParams;
  return <main className="auth-shell">
    <section className="auth-brand"><div className="brand">REIDAR</div><div className="brand-sub">MUSIC FINANCIAL INFRASTRUCTURE</div><div className="auth-copy"><div className="eyebrow">THE FINANCIAL LAYER FOR MUSIC</div><h1>Every right.<br/>Every royalty.<br/><span>Accounted for.</span></h1><p>One secure workspace for music organisations and the people who create, own and manage the work.</p><div className="auth-points"><span>01 · Rights and ownership</span><span>02 · Royalty accounting</span><span>03 · Transparent statements</span></div></div><div className="auth-foot">REIDAR · FINANCIAL INFRASTRUCTURE FOR MUSIC</div></section>
    <section className="auth-main"><div className="auth-card"><div className="eyebrow">WELCOME TO REIDAR</div><h2>Sign in to your workspace</h2><p className="panel-note">Use your REIDAR account to access your organisation and contributor dashboards.</p>
      {params.setup ? <div className="auth-alert">Supabase needs to be connected before accounts can be created. Add the environment variables and run the database migration in the README.</div> : null}
      {params.error ? <div className="auth-alert">{params.error}</div> : null}
      {params.demoError ? <div className="auth-alert">{params.demoError}</div> : null}
      {params.message ? <div className="auth-success">{params.message}</div> : null}
      <form action={signIn} className="auth-form"><input type="hidden" name="next" value={params.next || "/"}/><label>Email address<input className="input" type="email" name="email" placeholder="you@company.com" required autoComplete="email"/></label><label>Password<input className="input" type="password" name="password" placeholder="Your password" required autoComplete="current-password"/></label><button className="btn primary auth-submit" type="submit">Sign in to REIDAR</button></form>
      <details className="signup-details"><summary>Forgot your password?</summary><form action={requestPasswordReset} className="auth-form signup-form"><label>Email address<input className="input" type="email" name="email" placeholder="you@company.com" required autoComplete="email"/></label><button className="btn auth-submit" type="submit">Send password reset link</button></form></details>
      <div className="auth-divider"><span>OR EXPLORE REIDAR</span></div>
      <div className="demo-intro"><strong>Explore with a demo account</strong><p className="panel-note">Choose a role to enter a preloaded sample workspace. Demo activity is isolated and cannot access live payments or customer records.</p></div>
      <div className="demo-role-grid">{Object.entries(DEMO_ROLES).map(([key, profile]) => <form action={startDemo} key={key}><input type="hidden" name="role" value={key}/><button className="demo-role" type="submit"><span>{profile.label}</span><small>{profile.email}</small><b>Explore dashboard →</b></button></form>)}</div>
      <div className="auth-divider"><span>NEW TO REIDAR?</span></div><details className="signup-details"><summary>Create an organisation account</summary><form action={signUp} className="auth-form signup-form"><label>Your full name<input className="input" name="fullName" placeholder="Full name" required autoComplete="name"/></label><label>Work email<input className="input" name="email" type="email" placeholder="you@company.com" required autoComplete="email"/></label><label>Organisation name<input className="input" name="organisationName" placeholder="Your label, publisher or company" required/></label><label>Organisation type<select className="input" name="organisationType"><option value="label">Record label</option><option value="publisher">Music publisher</option><option value="distributor">Distributor</option><option value="management">Artist management</option><option value="independent">Independent / Individual</option></select></label><label>Create password<input className="input" type="password" name="password" minLength={8} placeholder="At least 8 characters" required autoComplete="new-password"/></label><button className="btn auth-submit" type="submit">Create REIDAR workspace</button></form></details>
      <p className="auth-legal">By continuing, you agree to use REIDAR in accordance with your organisation's access and financial controls.</p>
    </div></section>
  </main>;
}
