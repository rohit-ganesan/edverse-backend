import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Get Access Data function started")

interface AccessData {
  plan: string;
  role: string;
  features: string[];
  capabilities: string[];
}

// Canonical plan features map
const PLAN_FEATURES: Record<string, string[]> = {
  free: [
    'students.view', 'courses.view', 'classes.view',
    'attendance.view', 'attendance.mark',
    'results.view', 'notices.view', 'notices.send',
    'fees.view_overview', 'fees.structures.basic', 'fees.record_manual',
    'settings.integrations', 'org.manage', 'staff.invite'
  ],
  starter: [
    'attendance.bulk_import', 'results.enter', 'results.export',
    'classes.crud', 'classes.reschedule', 'courses.crud', 'courses.export',
    'students.crud', 'analytics.basic'
  ],
  growth: [
    'portal.parent', 'fees.online', 'notices.analytics', 'analytics.view',
    'fees.reminders.email', 'api.read'
  ],
  scale: [
    'audit.logs', 'auth.sso', 'fees.reconcile', 'fees.reminders.smswa', 'api.rw'
  ],
  enterprise: [
    'settings.branding', 'admissions.view', 'syllabus-advanced', 'admissions.stages', 'admissions.templates'
  ],
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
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

    // Get the authorization header
    const authorization = req.headers.get('Authorization')
    if (!authorization) {
      return new Response(
        JSON.stringify({ error: 'No authorization header' }),
        { 
          status: 401, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Verify user authentication
    const token = authorization.replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Invalid token' }),
        { 
          status: 401, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Get user's tenant membership (multi-tenant support)
    const { data: tenantMember, error: memberError } = await supabaseClient
      .from('tenant_members')
      .select(`
        role,
        tenants!inner(
          id,
          name,
          plan,
          status
        )
      `)
      .eq('user_id', user.id)
      .order('last_accessed', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (memberError || !tenantMember) {
      // User not in any tenant, return default access
      const defaultAccess: AccessData = {
        plan: 'free',
        role: 'teacher',
        features: PLAN_FEATURES.free,
        capabilities: ['classes.view', 'classes.take_attendance', 'results.enter', 'notices.send', 'students.view', 'courses.view', 'attendance.view', 'attendance.mark', 'results.view', 'fees.view_overview', 'notices.view'],
      }

      return new Response(
        JSON.stringify({
          success: true,
          data: defaultAccess
        }),
        { 
          status: 200, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check tenant status
    if (tenantMember.tenants.status !== 'active') {
      return new Response(
        JSON.stringify({ error: 'Tenant inactive' }),
        { 
          status: 403, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Get ALL tenant features (not just enabled ones)
    const { data: tenantFeatures, error: featuresError } = await supabaseClient
      .from('tenant_features')
      .select('feature, enabled')
      .eq('tenant_id', tenantMember.tenants.id)

    if (featuresError) {
      console.error('Error fetching tenant features:', featuresError)
      return new Response(
        JSON.stringify({ error: 'Failed to fetch tenant features' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Compute effective features (plan ⊕ overrides)
    const base = new Set(PLAN_FEATURES[tenantMember.tenants.plan] ?? []);
    for (const row of tenantFeatures ?? []) {
      if (row.enabled) base.add(row.feature);
      else base.delete(row.feature);
    }
    const effectiveFeatures = Array.from(base);

    // Map role to capabilities with missing admin/finance/parent capabilities
    const roleCapabilities: Record<string, string[]> = {
      owner: ['*'],
      admin: [
        // READ (route access)
        'students.view','courses.view','classes.view','attendance.view','results.view','notices.view','fees.view_overview',
        // WRITE / MGMT
        'courses.crud','classes.crud','classes.reschedule',
        'attendance.mark','attendance.bulk_import',
        'results.enter','results.publish','results.export',
        'fees.record_manual','fees.export',
        'staff.invite','org.manage','settings.integrations',
        // Growth / Enterprise (caps only; plan still gates)
        'analytics.view','notices.analytics','fees.online',
        'admissions.view','audit.logs','auth.sso','settings.branding','syllabus-advanced',
      ],
      teacher: [
        'classes.view','classes.take_attendance','results.enter','notices.send',
        'students.view','courses.view','attendance.view','attendance.mark','results.view','fees.view_overview','notices.view',
      ],
      admissions: ['students.view','students.crud','admissions.view','admissions.crud'],
      finance: [
        'fees.view_overview','fees.record_manual','fees.export','payments.view',
        'fees.online','fees.reconcile' // or 'fees.structures.advanced' if you prefer that key
      ],
      parent: ['portal.parent','students.view','results.view','attendance.view','notices.view'],
      student: ['portal.student','courses.view','results.view','attendance.view','notices.view'],
    }

    const accessData: AccessData = {
      plan: tenantMember.tenants.plan,
      role: tenantMember.role,
      features: effectiveFeatures,
      capabilities: roleCapabilities[tenantMember.role] || [],
    }

    console.log(`Access data retrieved for user ${user.id}:`, {
      plan: accessData.plan,
      role: accessData.role,
      featureCount: accessData.features.length,
      capabilityCount: accessData.capabilities.length,
    })

    return new Response(
      JSON.stringify({
        success: true,
        data: accessData
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in get-access-data function:', error)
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
