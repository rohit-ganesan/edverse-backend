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

// Canonical plan features map - Updated to match frontend resource.verb pattern
const PLAN_FEATURES: Record<string, string[]> = {
  free: [
    'students.view', 'courses.view', 'classes.view',
    'attendance.view', 'attendance.record',
    'results.view', 'notices.view', 'notices.send',
    'fees.view', 'fees.structures.basic', 'fees.record_manual',
    'settings.integrations', 'org.manage', 'staff.invite'
  ],
  starter: [
    'attendance.import', 'results.enter', 'results.export',
    'classes.create', 'classes.update', 'classes.delete', 'classes.reschedule', 
    'courses.create', 'courses.update', 'courses.delete', 'courses.export',
    'students.create', 'students.update', 'students.delete', 'analytics.view'
  ],
  growth: [
    'portal.parent', 'fees.online', 'notices.analytics', 'analytics.view',
    'fees.reminders.email', 'api.read'
  ],
  scale: [
    'audit.logs', 'auth.sso', 'fees.reconcile', 'fees.reminders.smswa', 'api.rw'
  ],
  enterprise: [
    'settings.branding', 'admissions.view', 'admissions.create', 'admissions.update', 'admissions.delete', 'syllabus.advanced'
  ],
};

// Plan rank for neededPlan enforcement
const PLAN_RANKS: Record<string, number> = {
  'free': 0,
  'starter': 1,
  'growth': 2,
  'scale': 3,
  'enterprise': 4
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
        capabilities: ['classes.view', 'attendance.view', 'attendance.record', 'results.view', 'results.enter', 'notices.view', 'notices.send', 'students.view', 'courses.view', 'fees.view'],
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
      console.error('Error fetching tenant features:', featuresError)
      return new Response(
        JSON.stringify({ error: 'Failed to fetch tenant features' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Get active grants for this tenant (if table exists)
    let activeGrants: any[] = []
    try {
      const { data: grantsData, error: grantsError } = await supabaseClient
        .from('tenant_feature_grants')
        .select('feature, reason, expires_at')
        .eq('tenant_id', tenantMember.tenants.id)
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .gte('starts_at', new Date().toISOString())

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
    const planFeatures = new Set(PLAN_FEATURES[tenantMember.tenants.plan] ?? []);
    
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
    
    const effectiveFeatures = Array.from(planFeatures);

    // Map role to capabilities with canonical resource.verb pattern
    const roleCapabilities: Record<string, string[]> = {
      owner: ['*'],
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
        'notices.view','notices.send','notices.analytics',
        // Fees
        'fees.view','fees.structures.basic','fees.record_manual','fees.export','fees.online','fees.reconcile',
        // Admin ops
        'staff.invite','org.manage','settings.integrations','settings.branding',
        // Analytics
        'analytics.view','analytics.advanced',
        // Admissions
        'admissions.view','admissions.create','admissions.update','admissions.delete',
        // Security / compliance
        'audit.logs','auth.sso',
        // Curriculum
        'syllabus.advanced',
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
      admissions: [
        'admissions.view','admissions.create','admissions.update','admissions.delete',
        'students.view','students.create','students.update',
      ],
      finance: [
        'fees.view',
        'fees.structures.basic',
        'fees.record_manual',
        'fees.export',
        'fees.online',     // plan/add-on gated
        'fees.reconcile',  // usually enterprise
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
      grantsCount: activeGrants?.length || 0,
      disabledFeatures: tenantFeatures?.filter(f => !f.enabled).length || 0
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
