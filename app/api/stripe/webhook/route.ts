import { NextResponse } from 'next/server';
import Stripe from 'stripe';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const secret = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !(secret.startsWith('sk_test_') || secret.startsWith('sk_live_')) || !webhookSecret) {
    return NextResponse.json({ error: 'Stripe webhook is not configured.' }, { status: 503 });
  }

  const signature = req.headers.get('stripe-signature');
  if (!signature) return NextResponse.json({ error: 'Missing Stripe signature.' }, { status: 400 });

  try {
    const stripe = new Stripe(secret);
    const event = stripe.webhooks.constructEvent(await req.text(), signature, webhookSecret);

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        // Persist event.id + session.id in a database before enabling production settlement.
        // Make persistence idempotent using Stripe's event.id to avoid duplicate processing.
        console.info('REIDAR checkout completed', {
          eventId: event.id,
          sessionId: session.id,
          paymentStatus: session.payment_status,
          amountTotal: session.amount_total,
          currency: session.currency,
          purpose: session.metadata?.purpose,
        });
        break;
      }
      case 'checkout.session.async_payment_failed':
      case 'checkout.session.expired':
        console.info('REIDAR checkout not completed', { eventId: event.id, type: event.type });
        break;
      default:
        // Acknowledge events not used by this workflow so Stripe does not retry them.
        break;
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('Stripe webhook verification failed:', error);
    return NextResponse.json({ error: 'Webhook signature verification failed.' }, { status: 400 });
  }
}
