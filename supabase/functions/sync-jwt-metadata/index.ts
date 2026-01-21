// ============================================================================
// JWT Metadata Sync Edge Function
// ============================================================================
// This function is called by database triggers to update Supabase Auth
// app_metadata when tenant/role/plan changes occur.
// ============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

serve(async (req) => {
  console.log('[JWT_SYNC] Edge Function called:', {
    method: req.method,
    url: req.url,
    timestamp: new Date().toISOString(),
  });

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    console.warn('[JWT_SYNC] Invalid method:', req.method);
    return new Response(
      JSON.stringify({ error: 'Method not allowed' }),
      { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
    const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!SUPABASE_URL || !SERVICE_KEY) {
      console.error('[JWT_SYNC] Missing Supabase configuration');
      return new Response(
        JSON.stringify({ error: 'Missing Supabase configuration' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Parse request body
    const { user_id, access_data } = await req.json();

    console.log('[JWT_SYNC] Processing sync request:', {
      user_id,
      role: access_data?.role,
      plan: access_data?.plan,
      tenant_id: access_data?.tenant_id,
      features_count: access_data?.features?.length || 0,
    });

    if (!user_id || !access_data) {
      console.warn('[JWT_SYNC] Missing required fields:', { user_id: !!user_id, access_data: !!access_data });
      return new Response(
        JSON.stringify({ error: 'Missing user_id or access_data' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Create Supabase admin client
    const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });

    // Update user's app_metadata
    console.log('[JWT_SYNC] Updating Supabase Auth metadata for user:', user_id);
    
    const { data, error } = await supabaseAdmin.auth.admin.updateUserById(
      user_id,
      {
        app_metadata: access_data
      }
    );

    if (error) {
      console.error('[JWT_SYNC] Failed to update user metadata:', {
        user_id,
        error: error.message,
        code: error.status,
      });
      return new Response(
        JSON.stringify({ error: 'Failed to update user metadata', details: error.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('[JWT_SYNC] Successfully updated JWT metadata:', {
      user_id,
      role: access_data.role,
      plan: access_data.plan,
      tenant_id: access_data.tenant_id,
      timestamp: new Date().toISOString(),
    });

    return new Response(
      JSON.stringify({ 
        success: true, 
        user_id,
        message: 'JWT metadata updated successfully',
        access_data: {
          role: access_data.role,
          plan: access_data.plan,
          tenant_id: access_data.tenant_id,
        }
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    console.error('[JWT_SYNC] Unexpected error in sync-jwt-metadata function:', {
      error: error.message,
      stack: error.stack,
      timestamp: new Date().toISOString(),
    });
    return new Response(
      JSON.stringify({ 
        error: 'Internal server error',
        details: error.message 
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
