import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { cookies } from 'next/headers';
import { DEMO_COOKIE, verifyDemoToken } from '@/lib/demo-session';

export const runtime = 'nodejs';
export async function GET(req: Request) {
  const cookieStore = await cookies();
  if (await verifyDemoToken(cookieStore.get(DEMO_COOKIE)?.value)) return NextResponse.json({ error: 'Stripe session details are unavailable in demo mode.' }, { status: 403 });
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) return NextResponse.json({ error: 'Stripe is not configured.' }, { status: 503 });
  const id = new URL(req.url).searchParams.get('session_id');
  if (!id || !id.startsWith('cs_')) return NextResponse.json({ error: 'A valid checkout session is required.' }, { status: 400 });
  try {
    const session = await new Stripe(secret).checkout.sessions.retrieve(id);
    if (session.metadata?.purpose !== 'royalty_distribution') return NextResponse.json({ error: 'This checkout is not a royalty distribution.' }, { status: 404 });
    let allocations = [];
    try { allocations = JSON.parse(session.metadata.allocations || '[]'); } catch { allocations = []; }
    return NextResponse.json({ status: session.payment_status, amount: session.amount_total, currency: session.currency, track: session.metadata.track, allocations });
  } catch {
    return NextResponse.json({ error: 'Unable to retrieve payment details.' }, { status: 404 });
  }
}
