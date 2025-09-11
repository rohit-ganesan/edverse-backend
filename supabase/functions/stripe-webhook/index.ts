import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Stripe Webhook function started")

// Stripe Price ID to Feature mapping
// TODO: Replace with actual Stripe price IDs when available
// MVP: Simplified feature mapping for 3-tier structure
// TODO: Re-enable post-MVP for advanced features  
const STRIPE_PRICE_TO_FEATURE: Record<string, string> = {
  // Growth tier features only for MVP
  'price_analytics': 'analytics.view',
  
  // TODO: Post-MVP add-ons
  // 'price_online_payments': 'fees.online',
  // 'price_sms_reminders': 'fees.reminders.smswa', 
  // 'price_advanced_analytics': 'analytics.advanced',
  // 'price_sso': 'auth.sso',
  // 'price_audit_logs': 'audit.logs',
  // 'price_branding': 'settings.branding',
  // 'price_admissions': 'admissions.view',
  // 'price_syllabus_advanced': 'syllabus.advanced',
};

// Stripe webhook events we care about
const RELEVANT_EVENTS = [
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.payment_succeeded',
  'invoice.payment_failed',
];

interface StripeWebhookEvent {
  id: string;
  type: string;
  data: {
    object: {
      id: string;
      customer: string;
      subscription?: string;
      status?: string;
      items?: {
        data: Array<{
          id: string;
          price: {
            id: string;
          };
          quantity: number;
        }>;
      };
      metadata?: Record<string, string>;
    };
  };
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Only allow POST requests
    if (req.method !== 'POST') {
      return new Response(
        JSON.stringify({ error: 'Method not allowed' }),
        { 
          status: 405, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Verify Stripe webhook signature (TODO: implement proper verification)
    const stripeSignature = req.headers.get('stripe-signature')
    if (!stripeSignature) {
      console.warn('No Stripe signature found in webhook')
      // In production, you should verify the signature
      // return new Response(JSON.stringify({ error: 'No signature' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // Parse webhook payload
    const body = await req.text()
    const event: StripeWebhookEvent = JSON.parse(body)
    
    console.log(`Processing Stripe webhook: ${event.type}`)

    // Only process relevant events
    if (!RELEVANT_EVENTS.includes(event.type)) {
      return new Response(
        JSON.stringify({ success: true, message: 'Event not relevant' }),
        { 
          status: 200, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Create Supabase client
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    )

    // Extract customer ID and subscription data
    const customerId = event.data.object.customer
    const subscriptionId = event.data.object.subscription || event.data.object.id
    const status = event.data.object.status
    const items = event.data.object.items?.data || []
    const metadata = event.data.object.metadata || {}

    // Get tenant_id from customer metadata or subscription metadata
    let tenantId = metadata.tenant_id
    
    if (!tenantId) {
      // Try to get from subscription metadata if this is a subscription event
      if (subscriptionId && event.type.includes('subscription')) {
        // In a real implementation, you'd fetch the subscription to get its metadata
        // For now, we'll try to find the tenant by customer ID
        const { data: tenantMember } = await supabaseClient
          .from('tenant_members')
          .select('tenant_id')
          .eq('user_id', customerId) // Assuming customer_id maps to user_id
          .limit(1)
          .maybeSingle()
        
        if (tenantMember) {
          tenantId = tenantMember.tenant_id
        }
      }
    }

    if (!tenantId) {
      console.error('Could not determine tenant_id for customer:', customerId)
      return new Response(
        JSON.stringify({ error: 'Tenant ID not found' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Process subscription items to determine active features
    const activeFeatures = new Set<string>()
    
    for (const item of items) {
      const feature = STRIPE_PRICE_TO_FEATURE[item.price.id]
      if (feature && item.quantity > 0) {
        activeFeatures.add(feature)
      }
    }

    // Get current grants for this tenant
    const { data: currentGrants, error: grantsError } = await supabaseClient
      .from('tenant_feature_grants')
      .select('id, feature, reason')
      .eq('tenant_id', tenantId)
      .eq('reason', 'paid_addon')

    if (grantsError) {
      console.error('Error fetching current grants:', grantsError)
      return new Response(
        JSON.stringify({ error: 'Failed to fetch current grants' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Determine which grants to add/remove
    const currentGrantFeatures = new Set(currentGrants?.map(g => g.feature) || [])
    const featuresToAdd = Array.from(activeFeatures).filter(f => !currentGrantFeatures.has(f))
    const featuresToRemove = Array.from(currentGrantFeatures).filter(f => !activeFeatures.has(f))

    // Add new grants
    for (const feature of featuresToAdd) {
      const { error: insertError } = await supabaseClient
        .from('tenant_feature_grants')
        .insert({
          tenant_id: tenantId,
          feature,
          reason: 'paid_addon',
          granted_by: null, // System grant
          metadata: {
            stripe_customer_id: customerId,
            stripe_subscription_id: subscriptionId,
            stripe_price_id: Object.keys(STRIPE_PRICE_TO_FEATURE).find(k => STRIPE_PRICE_TO_FEATURE[k] === feature)
          }
        })

      if (insertError) {
        console.error(`Error inserting grant for ${feature}:`, insertError)
      } else {
        // Log grant event
        await supabaseClient
          .from('tenant_feature_grant_events')
          .insert({
            tenant_id: tenantId,
            feature,
            event: 'granted',
            meta: {
              reason: 'paid_addon',
              stripe_customer_id: customerId,
              stripe_subscription_id: subscriptionId
            }
          })
        
        console.log(`Granted feature ${feature} to tenant ${tenantId}`)
      }
    }

    // Remove expired grants
    for (const feature of featuresToRemove) {
      const grantToRemove = currentGrants?.find(g => g.feature === feature)
      if (grantToRemove) {
        const { error: deleteError } = await supabaseClient
          .from('tenant_feature_grants')
          .delete()
          .eq('id', grantToRemove.id)

        if (deleteError) {
          console.error(`Error removing grant for ${feature}:`, deleteError)
        } else {
          // Log grant event
          await supabaseClient
            .from('tenant_feature_grant_events')
            .insert({
              tenant_id: tenantId,
              feature,
              event: 'revoked',
              meta: {
                reason: 'paid_addon_expired',
                stripe_customer_id: customerId,
                stripe_subscription_id: subscriptionId
              }
            })
          
          console.log(`Revoked feature ${feature} from tenant ${tenantId}`)
        }
      }
    }

    console.log(`Webhook processed successfully for tenant ${tenantId}:`, {
      added: featuresToAdd.length,
      removed: featuresToRemove.length,
      activeFeatures: Array.from(activeFeatures)
    })

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Webhook processed successfully',
        data: {
          tenantId,
          featuresAdded: featuresToAdd,
          featuresRemoved: featuresToRemove,
          activeFeatures: Array.from(activeFeatures)
        }
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in Stripe webhook function:', error)
    return new Response(
      JSON.stringify({ 
        error: 'Internal server error',
        details: error.message
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
})
