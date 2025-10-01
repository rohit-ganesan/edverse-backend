import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Get Access Data function started")

interface AccessData {
  plan: string;
  role: string;
  features: string[];
  capabilities: string[];
  trial_ends_at: string | null;
  tenant_name: string | null;
}

// MVP: Simplified 3-tier plan structure - synced with frontend planFeatures.ts
const PLAN_FEATURES: Record<string, string[]> = {
  free: [
    'students.view','courses.view','classes.view',
    'attendance.view','results.view','notices.view','fees.view',
    // allow admin screens visibility for owners/admins even on Free
    'staff.invite','org.manage','settings.integrations',
  ],
  starter: [
    'students.view','courses.view','classes.view',
    'attendance.view','results.view','notices.view','fees.view',
    'students.create','students.update','students.delete',
    'courses.create','courses.update','courses.delete',
    'classes.create','classes.update','classes.delete','classes.reschedule',
    'attendance.record','attendance.import',
    'results.enter','results.publish','results.export',
    'notices.send',
    'fees.record_manual','fees.export',
    'staff.invite','org.manage','settings.integrations',
    'portal.parent','portal.student',
  ],
  growth: [
    'students.view','courses.view','classes.view',
    'attendance.view','results.view','notices.view','fees.view',
    'students.create','students.update','students.delete',
    'courses.create','courses.update','courses.delete',
    'classes.create','classes.update','classes.delete','classes.reschedule',
    'attendance.record','attendance.import',
    'results.enter','results.publish','results.export',
    'notices.send',
    'fees.record_manual','fees.export',
    'staff.invite','org.manage','settings.integrations',
    'portal.parent','portal.student',
    'analytics.view',
  ],
};

// Plan rank for neededPlan enforcement - MVP: 3 tiers only
const PLAN_RANKS: Record<string, number> = {
  'free': 0,
  'starter': 1,
  'growth': 2,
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
        status,
        tenants!inner(
          id,
          name,
          plan,
          status,
          trial_ends_at
        )
      `)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .limit(1)
      .maybeSingle()

    if (memberError) {
      console.error('Error fetching tenant member:', memberError)
      return new Response(
        JSON.stringify({ error: 'Failed to fetch tenant membership' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    if (!tenantMember) {
      console.log('User not in any tenant, returning default access for user:', user.id)
      // User not in any tenant, return default access
      const defaultAccess: AccessData = {
        plan: 'free',
        role: 'student', // Default to student instead of teacher
        features: PLAN_FEATURES.free,
        capabilities: [], // Empty for unauthenticated users to prevent accidental access
        trial_ends_at: null,
        tenant_name: null,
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

    // Get ALL tenant features (enabled=false means "disable" only)
    const { data: tenantFeatures, error: featuresError } = await supabaseClient
      .from('tenant_features')
      .select('feature, enabled')
      .eq('tenant_id', tenantMember.tenants.id)

    if (featuresError) {
      console.warn('tenant_features read failed; proceeding with plan defaults', featuresError)
    }

    // Get active grants for this tenant (if table exists)
    let activeGrants: any[] = []
    try {
      const nowIso = new Date().toISOString();
      const { data: grantsData, error: grantsError } = await supabaseClient
        .from('tenant_feature_grants')
        .select('feature, reason, starts_at, expires_at')
        .eq('tenant_id', tenantMember.tenants.id)
        .lte('starts_at', nowIso)
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)

      if (grantsError) {
        console.warn('Error fetching active grants (table may not exist):', grantsError)
        activeGrants = [] // Default to empty array if table doesn't exist
      } else {
        activeGrants = grantsData || []
      }
    } catch (error) {
      console.warn('Exception fetching active grants (table may not exist):', error)
      activeGrants = [] // Default to empty array if table doesn't exist
    }

    // Compute effective features: plan ⊖ disables ⊕ active grants
    // MVP: Only support free/starter/growth plans
    const validPlan = ['free', 'starter', 'growth'].includes(tenantMember.tenants.plan) 
      ? tenantMember.tenants.plan 
      : 'free';
    const planFeatures = new Set(PLAN_FEATURES[validPlan] ?? []);
    
    // Remove features that are disabled by tenant_features (enabled=false)
    for (const row of tenantFeatures ?? []) {
      if (!row.enabled) {
        planFeatures.delete(row.feature);
      }
    }
    
    // Add features from active grants
    for (const grant of activeGrants ?? []) {
      planFeatures.add(grant.feature);
    }
    
    const effectiveFeatures = Array.from(planFeatures).sort();

    // IMPORTANT: roleCapabilities is plan-agnostic. Plan gating MUST be enforced via features/neededPlan.
    // Do NOT put analytics.view (or other plan-gated features) here. Use features per plan.
    // Map role to capabilities with canonical resource.verb pattern - MVP-only set
    const roleCapabilities: Record<string, string[]> = {
      owner: [
        // All Admin capabilities plus billing rights (explicit list ensures plan-gating still works)
        // Students
        'students.view','students.create','students.update','students.delete',
        // Courses
        'courses.view','courses.create','courses.update','courses.delete',
        // Classes
        'classes.view','classes.create','classes.update','classes.delete','classes.reschedule',
        // Attendance
        'attendance.view','attendance.record','attendance.import',
        // Results
        'results.view','results.enter','results.publish','results.export',
        // Notices
        'notices.view','notices.send',
        // Fees
        'fees.view','fees.record_manual','fees.export',
        // Admin ops
        'staff.invite','org.manage','settings.integrations',
        // Owner-only
        'billing.manage',
      ],
      admin: [
        // Students
        'students.view','students.create','students.update','students.delete',
        // Courses
        'courses.view','courses.create','courses.update','courses.delete',
        // Classes
        'classes.view','classes.create','classes.update','classes.delete','classes.reschedule',
        // Attendance
        'attendance.view','attendance.record','attendance.import',
        // Results
        'results.view','results.enter','results.publish','results.export',
        // Notices
        'notices.view','notices.send',
        // Fees
        'fees.view','fees.record_manual','fees.export',
        // Admin ops
        'staff.invite','org.manage','settings.integrations',
      ],
      teacher: [
        'classes.view',
        'attendance.view','attendance.record',
        'results.view','results.enter',
        'notices.view','notices.send',
        'students.view',
        'courses.view',
        'fees.view',
      ],
      finance: [
        'fees.view',
        'fees.record_manual',
        'fees.export',
      ],
      parent: [
        'portal.parent',
        'portal.parent.attendance.view',
        'portal.parent.results.view',
        'portal.parent.notices.view',
      ],
      student: [
        'portal.student',
        'portal.student.courses.view',
        'portal.student.results.view',
        'portal.student.attendance.view',
        'portal.student.notices.view',
      ],
    }

    const accessData: AccessData = {
      plan: validPlan, // Use validated plan
      role: tenantMember.role,
      features: effectiveFeatures,
      capabilities: roleCapabilities[tenantMember.role] || [],
      trial_ends_at: tenantMember.tenants.trial_ends_at || null,
      tenant_name: tenantMember.tenants.name || null,
    }

    console.log(`Access data retrieved for user ${user.id}:`, {
      tenantId: tenantMember.tenants.id,
      plan: accessData.plan,
      role: accessData.role,
      featureCount: accessData.features.length,
      capabilityCount: accessData.capabilities.length,
      grantsCount: activeGrants?.length || 0,
      disabledFeatures: tenantFeatures?.filter(f => !f.enabled).length || 0,
      trial_ends_at: accessData.trial_ends_at,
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
