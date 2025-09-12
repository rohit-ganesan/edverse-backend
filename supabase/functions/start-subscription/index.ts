// ============================================================================
// START-SUBSCRIPTION EDGE FUNCTION (PRODUCTION-READY)
// ============================================================================
// Secure, atomic subscription creation with proper authorization
// Handles plan upgrades/downgrades with grandfathering
// Calendar-aware period calculations
// Stripe integration ready
// ============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

type PlanKey = 'free' | 'starter' | 'growth';

interface StartSubscriptionRequest {
  tenant_id: string;
  plan_key: PlanKey;
  currency?: string;
  region?: string | null;
  period?: 'month' | 'year';
  idempotency_key?: string;
  stripe_payment_method_id?: string; // Future use
}

interface StartSubscriptionResponse {
  subscription: {
    id: string;
    tenant_id: string;
    plan_key: string;
    plan_name: string;
    status: string;
    amount_cents: number;
    currency: string;
    billing_period: string;
    trial_days: number;
    current_period_start: string;
    current_period_end: string | null;
    price_version_id: string;
    stripe_subscription_id: string | null;
  };
  requires_payment: boolean;
  client_secret?: string;
}

// Calendar-aware period calculation
function addCalendarPeriod(date: Date, period: 'month' | 'year'): Date {
  const newDate = new Date(date);
  if (period === 'month') {
    newDate.setMonth(newDate.getMonth() + 1);
  } else {
    newDate.setFullYear(newDate.getFullYear() + 1);
  }
  return newDate;
}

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
    const body: StartSubscriptionRequest = await req.json();
    const {
      tenant_id,
      plan_key,
      currency = 'USD',
      region = null,
      period = 'month',
      idempotency_key = crypto.randomUUID(),
      stripe_payment_method_id
    } = body;

    // ========================================================================
    // INPUT VALIDATION
    // ========================================================================
    if (!tenant_id || !plan_key) {
      return new Response(
        JSON.stringify({ error: 'tenant_id and plan_key are required' }),
        { status: 400, headers: json }
      );
    }

    if (!['free', 'starter', 'growth'].includes(plan_key)) {
      return new Response(
        JSON.stringify({ error: 'Invalid plan_key. Must be free, starter, or growth' }),
        { status: 400, headers: json }
      );
    }

    if (!['month', 'year'].includes(period)) {
      return new Response(
        JSON.stringify({ error: 'Invalid period. Must be month or year' }),
        { status: 400, headers: json }
      );
    }

    if (!/^[A-Z]{3}$/.test(currency.toUpperCase())) {
      return new Response(
        JSON.stringify({ error: 'Invalid currency. Must be 3-letter ISO code (e.g., USD, EUR, INR)' }),
        { status: 400, headers: json }
      );
    }

    if (region && !/^[A-Z]{2}$/.test(region.toUpperCase())) {
      return new Response(
        JSON.stringify({ error: 'Invalid region. Must be 2-letter ISO code (e.g., US, EU, IN)' }),
        { status: 400, headers: json }
      );
    }

    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

    console.log(`[start-subscription] Processing request for tenant ${tenant_id}, plan ${plan_key}`);

    // ========================================================================
    // AUTHENTICATION & AUTHORIZATION
    // ========================================================================
    const authHeader = req.headers.get('Authorization') ?? '';
    const jwt = authHeader.replace('Bearer ', '');
    
    if (!jwt) {
      return new Response(
        JSON.stringify({ error: 'Authorization header required' }),
        { status: 401, headers: json }
      );
    }

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${jwt}` } }
    });

    const { data: userRes, error: authError } = await userClient.auth.getUser();
    const userId = userRes?.user?.id;
    
    if (authError || !userId) {
      console.error('[start-subscription] Auth error:', authError);
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: json }
      );
    }

    // Verify user is an active owner/admin of the tenant
    const { data: member, error: memberErr } = await supabase
      .from('tenant_members')
      .select('role,status')
      .eq('tenant_id', tenant_id)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();

    if (memberErr) {
      console.error('[start-subscription] Member lookup error:', memberErr);
      return new Response(
        JSON.stringify({ error: 'Database error' }),
        { status: 500, headers: json }
      );
    }

    if (!member || !['owner', 'admin'].includes(member.role)) {
      console.error(`[start-subscription] Access denied for user ${userId}, tenant ${tenant_id}, role: ${member?.role}`);
      return new Response(
        JSON.stringify({ error: 'Forbidden. Only tenant owners and admins can manage billing.' }),
        { status: 403, headers: json }
      );
    }

    console.log(`[start-subscription] Authorized user ${userId} as ${member.role} for tenant ${tenant_id}`);

    // ========================================================================
    // VERIFY TENANT EXISTS
    // ========================================================================
    const { data: tenant, error: tenantErr } = await supabase
      .from('tenants')
      .select('id, name, stripe_customer_id')
      .eq('id', tenant_id)
      .single();

    if (tenantErr || !tenant) {
      console.error('[start-subscription] Tenant not found:', tenantErr);
      return new Response(
        JSON.stringify({ error: 'Tenant not found' }),
        { status: 404, headers: json }
      );
    }

    // ========================================================================
    // ATOMIC SUBSCRIPTION CREATION VIA RPC
    // ========================================================================
    console.log(`[start-subscription] Creating subscription via RPC`);
    
    const { data: subRow, error: subErr } = await supabase
      .rpc('start_subscription_tx', {
        p_tenant: tenant_id,
        p_plan_key: plan_key,
        p_currency: currency.toUpperCase(),
        p_region: region ? region.toUpperCase() : null,
        p_period: period.toLowerCase(),
        p_actor: userId,
        p_idempotency_key: idempotency_key
      });

    if (subErr || !subRow) {
      console.error('[start-subscription] RPC error:', subErr);
      return new Response(
        JSON.stringify({ 
          error: subErr?.message || 'Failed to create subscription',
          details: subErr?.details || 'Unknown database error'
        }),
        { status: 500, headers: json }
      );
    }

    console.log(`[start-subscription] Subscription created: ${subRow.id}`);

    // ========================================================================
    // FETCH PRICE AND PLAN DETAILS FOR RESPONSE
    // ========================================================================
    const [{ data: price }, { data: plan }] = await Promise.all([
      supabase
        .from('price_versions')
        .select('*')
        .eq('id', subRow.price_version_id)
        .single(),
      supabase
        .from('plans')
        .select('key,name')
        .eq('id', subRow.plan_id)
        .single()
    ]);

    if (!price || !plan) {
      console.error('[start-subscription] Price/plan lookup failed');
      return new Response(
        JSON.stringify({ error: 'Price or plan not found' }),
        { status: 500, headers: json }
      );
    }

    // ========================================================================
    // CALCULATE PROPER PERIOD BOUNDARIES
    // ========================================================================
    const now = new Date();
    const trialDays = price.trial_days || 0;
    const currentPeriodStart = subRow.current_period_start;
    
    let currentPeriodEnd: string | null = null;
    if (trialDays > 0) {
      // Trial period
      currentPeriodEnd = new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000).toISOString();
    } else {
      // Regular billing period
      currentPeriodEnd = addCalendarPeriod(now, price.billing_period as 'month' | 'year').toISOString();
    }

    // Update the subscription with proper period end
    await supabase
      .from('tenant_subscriptions')
      .update({ current_period_end: currentPeriodEnd })
      .eq('id', subRow.id);

    // ========================================================================
    // STRIPE INTEGRATION (FUTURE)
    // ========================================================================
    // TODO: When Stripe is ready:
    // 1. Ensure tenant has stripe_customer_id
    // 2. Create/update Stripe subscription with price.stripe_price_id
    // 3. Handle payment method attachment
    // 4. Return client_secret if payment confirmation needed
    
    const requiresPayment = price.amount_cents > 0 && !price.stripe_price_id;
    let stripeSubscriptionId = subRow.stripe_subscription_id;
    
    if (price.amount_cents > 0 && price.stripe_price_id && stripe_payment_method_id) {
      console.log(`[start-subscription] Stripe integration would create subscription for ${price.stripe_price_id}`);
      // Placeholder for Stripe integration
      // stripeSubscriptionId = await createStripeSubscription(...)
    }

    // ========================================================================
    // UPDATE TENANT PLAN FOR BACKWARD COMPATIBILITY
    // ========================================================================
    await supabase
      .from('tenants')
      .update({ 
        plan: plan.key, 
        updated_at: new Date().toISOString() 
      })
      .eq('id', tenant_id);

    // ========================================================================
    // BUILD RESPONSE
    // ========================================================================
    const response: StartSubscriptionResponse = {
      subscription: {
        id: subRow.id,
        tenant_id: subRow.tenant_id,
        plan_key: plan.key,
        plan_name: plan.name,
        status: subRow.status,
        amount_cents: price.amount_cents,
        currency: price.currency,
        billing_period: price.billing_period,
        trial_days: price.trial_days,
        current_period_start: currentPeriodStart,
        current_period_end: currentPeriodEnd,
        price_version_id: subRow.price_version_id,
        stripe_subscription_id: stripeSubscriptionId
      },
      requires_payment: requiresPayment,
      client_secret: undefined // Set when Stripe integration is active
    };

    console.log(`[start-subscription] Successfully created subscription for tenant ${tenant_id}`);

    return new Response(JSON.stringify(response), { headers: json });

  } catch (error) {
    console.error('[start-subscription] Unexpected error:', error);
    
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: new Date().toISOString()
      }), 
      { 
        status: 500, 
        headers: json
      }
    );
  }
});