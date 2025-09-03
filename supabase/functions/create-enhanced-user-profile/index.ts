import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface UserData {
  // Basic user info (matches users table)
  first_name: string;
  last_name: string;
  email: string;
  address?: string;
  role: 'owner' | 'admin' | 'teacher' | 'student' | 'parent';
  
  // Role-specific info (matches our actual tables)
  school_name?: string; // For owner/admin - goes to tenant name
  subjects?: string[]; // For teacher - goes to instructors table
  grade?: string; // For student - goes to students table
  parent_email?: string; // For student - goes to students table
}

interface UserProfile {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  address?: string;
  role: string;
  created_at: string;
  updated_at: string;
}

interface Tenant {
  id: string;
  name: string;
  plan: string;
  status: string;
  settings: any;
  metadata: any;
  created_at: string;
  updated_at: string;
}

interface TenantMember {
  id: string;
  tenant_id: string;
  user_id: string;
  role: string;
  status: string;
  permissions: any;
  joined_at: string;
  updated_at: string;
}

interface TenantFeature {
  id: string;
  tenant_id: string;
  feature: string;
  enabled: boolean;
  settings: any;
  created_at: string;
  updated_at: string;
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Create a Supabase client with the Auth context of the function
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    )

    // Get the user from the auth context
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser()
    if (authError || !user) {
      throw new Error('Authentication required')
    }

    // Get the user data from the request body
    const { userData }: { userData: UserData } = await req.json()
    
    if (!userData) {
      throw new Error('User data is required')
    }

    console.log('Creating enhanced user profile for:', user.email)
    console.log('User data:', userData)

    // Step 1: Create or get tenant
    let tenantId: string
    
    if (userData.role === 'owner' || userData.role === 'admin') {
      // Create a new tenant for owners/admins
      const { data: tenant, error: tenantError } = await supabaseClient
        .from('tenants')
        .insert({
          name: userData.school_name || `${userData.first_name}'s School`,
          plan: 'free',
          status: 'active',
          settings: {},
          metadata: {}
        })
        .select()
        .single()

      if (tenantError) {
        console.error('Error creating tenant:', tenantError)
        throw new Error('Failed to create tenant')
      }

      tenantId = tenant.id
      console.log('Created new tenant:', tenantId)
    } else {
      // For teachers, students, parents - join the default tenant
      const { data: defaultTenant, error: tenantError } = await supabaseClient
        .from('tenants')
        .select('id')
        .eq('name', 'Default School')
        .single()

      if (tenantError) {
        // Create default tenant if it doesn't exist
        const { data: newDefaultTenant, error: createError } = await supabaseClient
          .from('tenants')
          .insert({
            name: 'Default School',
            plan: 'free',
            status: 'active',
            settings: {},
            metadata: {}
          })
          .select()
          .single()

        if (createError) {
          console.error('Error creating default tenant:', createError)
          throw new Error('Failed to create default tenant')
        }

        tenantId = newDefaultTenant.id
      } else {
        tenantId = defaultTenant.id
      }
      
      console.log('Using default tenant:', tenantId)
    }

    // Step 2: Create user profile in users table
    const { data: userProfile, error: userError } = await supabaseClient
      .from('users')
      .insert({
        id: user.id,
        email: userData.email,
        first_name: userData.first_name,
        last_name: userData.last_name,
        address: userData.address || '',
        role: userData.role === 'owner' ? 'Administrator' : 
              userData.role === 'admin' ? 'Administrator' :
              userData.role === 'teacher' ? 'Instructor' :
              userData.role === 'student' ? 'Student' : 'Parent'
      })
      .select()
      .single()

    if (userError) {
      console.error('Error creating user profile:', userError)
      throw new Error('Failed to create user profile')
    }

    console.log('Created user profile:', userProfile.id)

    // Step 3: Create tenant member
    const { data: tenantMember, error: memberError } = await supabaseClient
      .from('tenant_members')
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        role: userData.role,
        status: 'active',
        permissions: {},
        class_ids: [],
        student_ids: []
      })
      .select()
      .single()

    if (memberError) {
      console.error('Error creating tenant member:', memberError)
      throw new Error('Failed to create tenant member')
    }

    console.log('Created tenant member:', tenantMember.id)

    // Step 4: Create default features for new tenants (only for owner/admin)
    if (userData.role === 'owner' || userData.role === 'admin') {
      const defaultFeatures = [
        'attendance.view', 'attendance.mark',
        'results.view', 'classes.view', 'courses.view',
        'students.view', 'fees.view_overview',
        'notices.view', 'notices.send',
        'org.manage', 'staff.invite', 'settings.integrations'
      ]

      const featureInserts = defaultFeatures.map(feature => ({
        tenant_id: tenantId,
        feature,
        enabled: true,
        settings: {}
      }))

      const { error: featuresError } = await supabaseClient
        .from('tenant_features')
        .insert(featureInserts)

      if (featuresError) {
        console.error('Error creating default features:', featuresError)
        // Don't throw error here as this is not critical
      } else {
        console.log('Created default features for tenant')
      }
    }

    // Step 5: Create role-specific records
    if (userData.role === 'teacher') {
      // Create instructor record
      const { error: instructorError } = await supabaseClient
        .from('instructors')
        .insert({
          id: user.id,
          subjects: userData.subjects || [],
          courses: []
        })

      if (instructorError) {
        console.error('Error creating instructor record:', instructorError)
        // Don't throw error here as this is not critical
      } else {
        console.log('Created instructor record')
      }
    }

    if (userData.role === 'student') {
      // Create student record
      const { error: studentError } = await supabaseClient
        .from('students')
        .insert({
          id: user.id,
          grade: userData.grade || '',
          parent_email: userData.parent_email || null,
          enrolled_courses: []
        })

      if (studentError) {
        console.error('Error creating student record:', studentError)
        // Don't throw error here as this is not critical
      } else {
        console.log('Created student record')
      }
    }

    console.log('Enhanced user profile creation completed successfully')

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Enhanced user profile created successfully',
        data: {
          user: userProfile,
          tenant: { id: tenantId },
          tenantMember
        }
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    )

  } catch (error) {
    console.error('Error in create-enhanced-user-profile:', error)
    
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      }
    )
  }
})
