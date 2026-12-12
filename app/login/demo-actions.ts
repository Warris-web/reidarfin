'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createDemoProfile, DEMO_COOKIE, DEMO_MAX_AGE, DEMO_ROLES, signDemoSession, type DemoRole } from '@/lib/demo-session';

export async function startDemo(formData: FormData) {
  const role = String(formData.get('role') || '') as DemoRole;
  if (!Object.hasOwn(DEMO_ROLES, role)) redirect('/login?demoError=Choose%20a%20valid%20demo%20role');
  try {
    const token = await signDemoSession(createDemoProfile(role));
    const jar = await cookies();
    jar.set(DEMO_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: DEMO_MAX_AGE });
  } catch (error) {
    console.error('Demo session setup failed:', error);
    redirect('/login?demoError=Demo%20login%20is%20not%20configured.%20Set%20DEMO_SESSION_SECRET.');
  }
  redirect('/');
}

export async function endDemo() {
  const jar = await cookies();
  jar.delete(DEMO_COOKIE);
  redirect('/login');
}
