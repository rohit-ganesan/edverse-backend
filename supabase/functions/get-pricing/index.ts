// ============================================================================
// GET-PRICING EDGE FUNCTION
// ============================================================================
// Returns current public pricing for all plans based on currency/region/period
// Supports price versioning and regional pricing
// Cacheable for performance
// ============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

interface PricingPlan {
  plan_key: 'free' | 'starter' | 'growth';
  plan_name: string;
  currency: string;
  region: string | null;
  period: 'month' | 'year';
  price_version_id: string | null;
  amount_cents: number;
  trial_days: number;
  features: string[];
  effective_from: string | null;
  stripe_price_id: string | null;
  sort_order: number;
}

interface PricingResponse {
  plans: PricingPlan[];
  as_of: string;
  currency: string;
  region: string | null;
  period: string;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const json = { ...corsHeaders, 'Content-Type': 'application/json' };

  try {
    const url = new URL(req.url);
    const currency = (url.searchParams.get('currency') || 'USD').toUpperCase();
    const region = url.searchParams.get('region')?.toUpperCase() ?? null;
    const period = (url.searchParams.get('period') || 'month').toLowerCase();
    const at = url.searchParams.get('at') || new Date().toISOString();

    // Enhanced input validation
    if (!['month', 'year'].includes(period)) {
      return new Response(
        JSON.stringify({ error: 'Invalid period. Must be "month" or "year"' }),
        { status: 400, headers: json }
      );
    }

    if (!/^[A-Z]{3}$/.test(currency)) {
      return new Response(
        JSON.stringify({ error: 'Invalid currency. Must be 3-letter ISO code (e.g., USD, EUR, INR)' }),
        { status: 400, headers: json }
      );
    }

    if (region && !/^[A-Z]{2}$/.test(region)) {
      return new Response(
        JSON.stringify({ error: 'Invalid region. Must be 2-letter ISO code (e.g., US, EU, IN)' }),
        { status: 400, headers: json }
      );
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    console.log(`[get-pricing] Fetching pricing for ${currency}/${region}/${period} at ${at}`);

    // Fetch public plans with updated_at for ETag calculation
    const { data: plans, error: plansErr } = await supabase
      .from('plans')
      .select('id,key,name,sort_order,is_public,updated_at')
      .eq('is_public', true)
      .order('sort_order', { ascending: true });

    if (plansErr) {
      console.error('[get-pricing] Plans fetch error:', plansErr);
      throw plansErr;
    }

    if (!plans || plans.length === 0) {
      return new Response(
        JSON.stringify({ 
          plans: [], 
          as_of: at,
          currency,
          region,
          period 
        }),
        { 
          headers: { 
            ...corsHeaders, 
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=300'
          }
        }
      );
    }

    // Fetch all candidate price versions for those plans/currency/period & time window
    const planIds = plans.map(p => p.id);
    
    const { data: prices, error: pvErr } = await supabase
      .from('price_versions')
      .select('id,plan_id,currency,region,amount_cents,billing_period,trial_days,version,effective_from,effective_to,public_features,stripe_price_id,is_active,updated_at')
      .in('plan_id', planIds)
      .eq('currency', currency)
      .eq('billing_period', period)
      .eq('is_active', true)
      .lte('effective_from', at)
      .or(`effective_to.is.null,effective_to.gt.${at}`);

    if (pvErr) {
      console.error('[get-pricing] Price versions fetch error:', pvErr);
      throw pvErr;
    }

    console.log(`[get-pricing] Found ${prices?.length || 0} price versions`);

    // Group price versions by plan
    const byPlan: Record<string, any[]> = {};
    for (const p of prices ?? []) {
      byPlan[p.plan_id] ||= [];
      byPlan[p.plan_id].push(p);
    }

    // Choose best price per plan: prefer exact region over null; then most recent effective_from; then highest version
    const selectBestPrice = (candidates: any[]) => {
      if (!candidates || candidates.length === 0) return null;
      
      return candidates
        .filter(x => x.is_active)
        .sort((a, b) => {
          // Region score: exact match > null > other region
          const regionScoreA = a.region === region ? 2 : (a.region === null ? 1 : 0);
          const regionScoreB = b.region === region ? 2 : (b.region === null ? 1 : 0);
          if (regionScoreB !== regionScoreA) return regionScoreB - regionScoreA;
          
          // Latest effective_from first
          if (a.effective_from !== b.effective_from) {
            return new Date(b.effective_from).getTime() - new Date(a.effective_from).getTime();
          }
          
          // Highest version as tie-breaker
          return (b.version ?? 0) - (a.version ?? 0);
        })[0] ?? null;
    };

    // Build response payload
    const payload: PricingPlan[] = plans.map(pl => {
      const bestPrice = selectBestPrice(byPlan[pl.id] ?? []);
      return {
        plan_key: pl.key as 'free' | 'starter' | 'growth',
        plan_name: pl.name,
        currency,
        region,
        period: period as 'month' | 'year',
        price_version_id: bestPrice?.id ?? null,
        amount_cents: bestPrice?.amount_cents ?? 0,
        trial_days: bestPrice?.trial_days ?? 0,
        features: bestPrice?.public_features ?? [],
        effective_from: bestPrice?.effective_from ?? null,
        stripe_price_id: bestPrice?.stripe_price_id ?? null,
        sort_order: pl.sort_order
      };
    });

    const response: PricingResponse = {
      plans: payload,
      as_of: at,
      currency,
      region,
      period
    };

    // Calculate stable ETag based on actual data changes
    const maxUpdatedAt = new Date(Math.max(
      ...(prices ?? []).map(p => new Date(p.updated_at ?? p.effective_from ?? at).getTime()),
      ...(plans ?? []).map(p => new Date(p.updated_at ?? at).getTime())
    ));
    const etag = `"${currency}-${region}-${period}-${maxUpdatedAt.getTime()}"`;

    console.log(`[get-pricing] Returning ${payload.length} plans with ETag ${etag}`);

    return new Response(JSON.stringify(response), {
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
        // Cache for 5 minutes - pricing doesn't change frequently
        'Cache-Control': 'public, max-age=300',
        // Stable ETag based on data changes
        'ETag': etag
      }
    });

  } catch (error) {
    console.error('[get-pricing] Error:', error);
    
    return new Response(
      JSON.stringify({ 
        error: error.message || 'Internal server error',
        timestamp: new Date().toISOString()
      }), 
      { 
        status: 500, 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        }
      }
    );
  }
});
