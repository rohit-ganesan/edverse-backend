import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Fix User Tenant Membership function started")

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

    // Check if user already has a tenant membership
    const { data: existingMember, error: memberError } = await supabaseClient
      .from('tenant_members')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()

    if (memberError) {
      console.error('Error checking existing membership:', memberError)
      return new Response(
        JSON.stringify({ error: 'Failed to check existing membership' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    if (existingMember) {
      return new Response(
        JSON.stringify({
          success: true,
          message: 'User already has tenant membership',
          data: existingMember
        }),
        { 
          status: 200, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Get user profile to determine role
    const { data: userProfile, error: profileError } = await supabaseClient
      .from('users')
      .select('*')
      .eq('id', user.id)
      .single()

    if (profileError) {
      console.error('Error fetching user profile:', profileError)
      return new Response(
        JSON.stringify({ error: 'Failed to fetch user profile' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Map user role to tenant role
    const tenantRole = userProfile.role === 'Administrator' ? 'owner' :
                      userProfile.role === 'Instructor' ? 'teacher' :
                      userProfile.role === 'Student' ? 'student' :
                      userProfile.role === 'Parent' ? 'parent' : 'teacher'

    // Create tenant member record
    const { data: tenantMember, error: createError } = await supabaseClient
      .from('tenant_members')
      .insert({
        tenant_id: '00000000-0000-0000-0000-000000000001', // Default tenant
        user_id: user.id,
        role: tenantRole,
        status: 'active',
        permissions: {},
        class_ids: [],
        student_ids: []
      })
      .select()
      .single()

    if (createError) {
      console.error('Error creating tenant member:', createError)
      return new Response(
        JSON.stringify({ error: 'Failed to create tenant member' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    console.log(`Created tenant member for user ${user.id}:`, tenantMember)

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Tenant membership created successfully',
        data: tenantMember
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in fix-user-tenant-membership function:', error)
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
