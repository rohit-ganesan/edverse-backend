import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST")
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  const json = { ...corsHeaders, "Content-Type": "application/json" };

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace("Bearer ", "");
    if (!jwt) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: json });

    const svc = createClient(SUPABASE_URL, SERVICE_KEY);

    // Verify the user is authenticated and has admin privileges
    const { data: { user }, error: authError } = await createClient(
      SUPABASE_URL,
      Deno.env.get("SUPABASE_ANON_KEY") ?? '',
      { global: { headers: { Authorization: `Bearer ${jwt}` } } }
    ).auth.getUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: json });
    }

    // Check if user is an admin/owner
    const { data: member, error: memberError } = await svc
      .from('tenant_members')
      .select('role')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .single();

    if (memberError || !member || !['owner', 'admin'].includes(member.role)) {
      return new Response(JSON.stringify({ error: "Admin access required" }), { status: 403, headers: json });
    }

    // Execute the downgrade function
    const { data: downgradeResults, error: downgradeError } = await svc
      .rpc('downgrade_expired_trials');

    if (downgradeError) {
      console.error('Error executing downgrade:', downgradeError);
      return new Response(JSON.stringify({ 
        error: "Failed to execute downgrade", 
        details: downgradeError.message 
      }), { status: 500, headers: json });
    }

    // Count successful downgrades
    const downgradedCount = downgradeResults?.filter(r => r.tenant_id !== null).length || 0;
    const downgradedTenants = downgradeResults?.filter(r => r.tenant_id !== null) || [];

    console.log(`Trial downgrade completed: ${downgradedCount} tenants downgraded`);

    return new Response(JSON.stringify({
      success: true,
      message: `Successfully processed ${downgradedCount} expired trials`,
      downgraded_count: downgradedCount,
      downgraded_tenants: downgradedTenants,
      timestamp: new Date().toISOString()
    }), { headers: json });

  } catch (e) {
    console.error('Error in trigger-trial-downgrade:', e);
    return new Response(JSON.stringify({ 
      error: "Internal server error", 
      details: e.message 
    }), { status: 500, headers: json });
  }
});
