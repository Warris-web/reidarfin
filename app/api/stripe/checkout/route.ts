import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { cookies } from 'next/headers';
import { DEMO_COOKIE, verifyDemoToken } from '@/lib/demo-session';

export const runtime = 'nodejs';
type Allocation = { name: string; role: string; share: number };

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const demoSession = await verifyDemoToken(cookieStore.get(DEMO_COOKIE)?.value);
    if (demoSession) return NextResponse.json({ error: 'Payments are disabled in the REIDAR demo environment. Sign in with a real account to use payment features.' }, { status: 403 });
    const secret = process.env.STRIPE_SECRET_KEY;
    if (!secret || !(secret.startsWith('sk_test_') || secret.startsWith('sk_live_'))) {
      return NextResponse.json({ error: 'Stripe is not configured. Add your Stripe test secret key to .env.local.' }, { status: 503 });
    }
    const body = await req.json();
    const amount = Number(body.amount);
    if (body.approved !== true) return NextResponse.json({ error: 'The payment batch must be approved before collection.' }, { status: 409 });
    const allocations = body.allocations as Allocation[];
    const track = String(body.track || 'Royalty distribution').slice(0, 100);
    if (!Number.isSafeInteger(amount) || amount < 100 || amount > 99_999_999) {
      return NextResponse.json({ error: 'Enter a valid collection amount of at least $1.00.' }, { status: 400 });
    }
    if (!Array.isArray(allocations) || allocations.length < 1 || allocations.length > 5 || allocations.some(p => !p.name?.trim() || !Number.isFinite(p.share) || p.share < 0) || Math.abs(allocations.reduce((s, p) => s + p.share, 0) - 100) > 0.000001) {
      return NextResponse.json({ error: 'Contributor allocations must have names and add up to exactly 100%.' }, { status: 400 });
    }
    const normalized = allocations.map(p => ({ name: p.name.slice(0, 60), role: String(p.role || 'Contributor').slice(0, 40), share: p.share }));
    const allocationMetadata = JSON.stringify(normalized);
    if (allocationMetadata.length > 450) return NextResponse.json({ error: 'Please shorten contributor names or reduce the number of payees in this batch.' }, { status: 400 });
    const stripe = new Stripe(secret);
    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
    const session = await stripe.checkout.sessions.create({
      mode: 'payment', payment_method_types: ['card'],
      line_items: [{ price_data: { currency: 'usd', product_data: { name: `Royalty distribution · ${track}`, description: `Collection for ${normalized.length} rights holders` }, unit_amount: amount }, quantity: 1 }],
      success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/checkout/cancel`,
      metadata: { purpose: 'royalty_distribution', track, allocations: allocationMetadata },
    });
    if (!session.url) return NextResponse.json({ error: 'Stripe did not return a checkout URL.' }, { status: 502 });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('Stripe checkout error:', error);
    return NextResponse.json({ error: 'Unable to create Stripe Checkout session.' }, { status: 500 });
  }
}
