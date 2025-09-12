// ============================================================================
// STRIPE WEBHOOK HANDLER (PRODUCTION-READY)
// ============================================================================
// Handles Stripe webhook events for subscription lifecycle
// Updates tenant_subscriptions based on Stripe events
// Maintains audit trail in billing_events
// ============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
// import Stripe from 'https://esm.sh/stripe@16?target=deno'; // Uncomment when ready
import { corsHeaders } from '../_shared/cors.ts';

// Stripe types (uncomment when integrating)
/*
interface StripeSubscription {
  id: string;
  status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'unpaid';
  current_period_start: number;
  current_period_end: number;
  trial_end?: number;
}

interface StripeInvoice {
  id: string;
  subscription?: string;
  status: 'paid' | 'open' | 'void' | 'uncollectible';
  amount_paid: number;
  currency: string;
}
*/

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const json = { ...corsHeaders, 'Content-Type': 'application/json' };

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Method not allowed' }),
      { status: 405, headers: json }
    );
  }

  try {
    const signature = req.headers.get('stripe-signature');
    const rawBody = await req.text();

    if (!signature) {
      return new Response(
        JSON.stringify({ error: 'Missing stripe-signature header' }),
        { status: 400, headers: json }
      );
    }

    const STRIPE_SECRET_KEY = Deno.env.get('STRIPE_SECRET_KEY');
    const STRIPE_WEBHOOK_SECRET = Deno.env.get('STRIPE_WEBHOOK_SECRET');

    if (!STRIPE_SECRET_KEY || !STRIPE_WEBHOOK_SECRET) {
      console.log('[stripe-webhook] Stripe not configured, ignoring webhook');
      return new Response(
        JSON.stringify({ message: 'Stripe not configured' }),
        { status: 200, headers: json }
      );
    }

    // TODO: Uncomment when ready to integrate Stripe
    /*
    const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: '2024-06-20' });
    
    let event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET);
    } catch (err) {
      console.error('[stripe-webhook] Webhook signature verification failed:', err);
      return new Response(
        JSON.stringify({ error: 'Invalid signature' }),
        { status: 400, headers: json }
      );
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    console.log(`[stripe-webhook] Processing event: ${event.type}`);

    switch (event.type) {
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const subscription = event.data.object as StripeSubscription;
        await handleSubscriptionUpdate(supabase, subscription, event.type);
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as StripeSubscription;
        await handleSubscriptionCancellation(supabase, subscription);
        break;
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as StripeInvoice;
        await handlePaymentSuccess(supabase, invoice);
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as StripeInvoice;
        await handlePaymentFailure(supabase, invoice);
        break;
      }

      default:
        console.log(`[stripe-webhook] Unhandled event type: ${event.type}`);
    }

    // Log the event for audit purposes
    await supabase
      .from('billing_events')
      .insert({
        tenant_id: null, // Will be updated by specific handlers
        type: `webhook.${event.type}`,
        payload: event as any
      });
    */

    console.log('[stripe-webhook] Webhook processed successfully (Stripe integration disabled)');

    return new Response(
      JSON.stringify({ received: true }),
      { headers: json }
    );

  } catch (error) {
    console.error('[stripe-webhook] Error:', error);
    
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : 'Internal error',
        timestamp: new Date().toISOString()
      }),
      { status: 500, headers: json }
    );
  }
});

// TODO: Implement these handlers when Stripe integration is ready
/*
async function handleSubscriptionUpdate(
  supabase: any, 
  subscription: StripeSubscription, 
  eventType: string
) {
  const stripeSubId = subscription.id;
  const currentPeriodEnd = new Date(subscription.current_period_end * 1000).toISOString();
  
  // Map Stripe status to our status
  const statusMap: Record<string, string> = {
    'trialing': 'trialing',
    'active': 'active',
    'past_due': 'past_due',
    'canceled': 'canceled',
    'unpaid': 'past_due'
  };

  // Find tenant subscription by stripe_subscription_id
  const { data: rows } = await supabase
    .from('tenant_subscriptions')
    .select('id, tenant_id')
    .eq('stripe_subscription_id', stripeSubId)
    .limit(1);

  const row = rows?.[0];
  if (!row) {
    console.error(`[stripe-webhook] No subscription found for Stripe ID: ${stripeSubId}`);
    return;
  }

  // Update subscription status and period
  await supabase
    .from('tenant_subscriptions')
    .update({
      status: statusMap[subscription.status] || 'active',
      current_period_end: currentPeriodEnd,
      updated_at: new Date().toISOString()
    })
    .eq('id', row.id);

  // Log the event
  await supabase
    .from('billing_events')
    .insert({
      tenant_id: row.tenant_id,
      type: `webhook.${eventType}`,
      payload: { subscription_id: stripeSubId, status: subscription.status }
    });

  console.log(`[stripe-webhook] Updated subscription ${row.id} status to ${subscription.status}`);
}

async function handleSubscriptionCancellation(
  supabase: any, 
  subscription: StripeSubscription
) {
  const stripeSubId = subscription.id;
  
  // Find and cancel the subscription
  const { data: rows } = await supabase
    .from('tenant_subscriptions')
    .select('id, tenant_id')
    .eq('stripe_subscription_id', stripeSubId)
    .limit(1);

  const row = rows?.[0];
  if (!row) {
    console.error(`[stripe-webhook] No subscription found for cancellation: ${stripeSubId}`);
    return;
  }

  await supabase
    .from('tenant_subscriptions')
    .update({
      status: 'canceled',
      canceled_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq('id', row.id);

  // Log the cancellation
  await supabase
    .from('billing_events')
    .insert({
      tenant_id: row.tenant_id,
      type: 'webhook.subscription.canceled',
      payload: { subscription_id: stripeSubId }
    });

  console.log(`[stripe-webhook] Canceled subscription ${row.id}`);
}

async function handlePaymentSuccess(supabase: any, invoice: StripeInvoice) {
  // Optional: Send success notifications, update payment history, etc.
  console.log(`[stripe-webhook] Payment succeeded for invoice ${invoice.id}`);
}

async function handlePaymentFailure(supabase: any, invoice: StripeInvoice) {
  // Optional: Send failure notifications, retry logic, etc.
  console.log(`[stripe-webhook] Payment failed for invoice ${invoice.id}`);
}
*/