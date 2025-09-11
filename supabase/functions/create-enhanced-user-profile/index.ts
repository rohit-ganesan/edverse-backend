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
  role: 'owner' | 'admin' | 'teacher' | 'finance' | 'student' | 'parent';
  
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
    // Create a Supabase client with service role for database operations
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Create a client with user context to get the authenticated user
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    )

    // Get the user from the auth context
    const { data: { user }, error: authError } = await userClient.auth.getUser()
    if (authError || !user) {
      throw new Error('Authentication required')
    }

    // Get the user data from the request body
    const requestBody = await req.json()
    console.log('DEBUG: Raw request body:', JSON.stringify(requestBody, null, 2))
    console.log('DEBUG: requestBody.userData:', JSON.stringify(requestBody.userData, null, 2))
    
    const userData: UserData = requestBody.userData
    
    if (!userData) {
      throw new Error('User data is required')
    }

    console.log('Creating enhanced user profile for:', user.email)
    console.log('User data:', userData)
    console.log('DEBUG: userData.role direct access:', userData.role)

    // Step 1: Create or get tenant
    let tenantId: string
    
    if (userData.role === 'owner' || userData.role === 'admin') {
      // Create or get tenant for owners/admins
      const tenantName = userData.school_name || `${userData.first_name}'s School`
      
      // First try to find existing tenant
      const { data: existingTenant, error: findError } = await supabaseClient
        .from('tenants')
        .select('id')
        .eq('name', tenantName)
        .single()

      if (existingTenant && !findError) {
        tenantId = existingTenant.id
        console.log('Using existing tenant:', tenantId)
      } else {
        // Create new tenant if not found
        const { data: tenant, error: tenantError } = await supabaseClient
          .from('tenants')
          .insert({
            name: tenantName,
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
      }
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

    console.log('DEBUG: userData after tenant creation:', userData);
    console.log('DEBUG: userData.role after tenant creation:', userData.role);

    // Step 2: Validate and map role
    // STRICT role mapping - only accept exact role values from StepByStepSignUpForm
    console.log('DEBUG: userData before role validation:', userData);
    console.log('DEBUG: userData.role before validation:', userData.role);
    
    const validRoles = ['owner', 'admin', 'teacher', 'finance', 'parent', 'student'];
    const tenantRole = validRoles.includes(userData.role) ? userData.role : 'student';
    
    if (!validRoles.includes(userData.role)) {
      console.warn(`Invalid role received: ${userData.role}, defaulting to 'student'`);
    }

    // Step 3: Create or update user profile in users table
    const { data: userProfile, error: userError } = await supabaseClient
      .from('users')
      .upsert({
        id: user.id,
        email: userData.email,
        first_name: userData.first_name,
        last_name: userData.last_name,
        address: userData.address || '',
        role: tenantRole // Use the same role value for both tables
      }, {
        onConflict: 'id'
      })
      .select()
      .single()

    if (userError) {
      console.error('Error creating/updating user profile:', userError)
      console.error('User data being inserted:', {
        id: user.id,
        email: userData.email,
        first_name: userData.first_name,
        last_name: userData.last_name,
        address: userData.address || '',
        role: tenantRole
      })
      throw new Error(`Failed to create user profile: ${userError.message}`)
    }

    console.log('Created user profile:', userProfile.id)

    // Step 4: Create or update tenant member

    const { data: tenantMember, error: memberError } = await supabaseClient
      .from('tenant_members')
      .upsert({
        tenant_id: tenantId,
        user_id: user.id,
        role: tenantRole,
        status: 'active',
        permissions: {},
        class_ids: [],
        student_ids: []
      }, {
        onConflict: 'user_id,tenant_id'
      })
      .select()
      .single()

    if (memberError) {
      console.error('Error creating/updating tenant member:', memberError)
      console.error('Tenant member data being inserted:', {
        tenant_id: tenantId,
        user_id: user.id,
        role: tenantRole,
        status: 'active',
        permissions: {},
        class_ids: [],
        student_ids: []
      })
      throw new Error(`Failed to create tenant member: ${memberError.message}`)
    }

    console.log('Created tenant member:', tenantMember.id)

    // Step 5: Create default features for new tenants (only for owner/admin)
    if (tenantRole === 'owner' || tenantRole === 'admin') {
      const defaultFeatures = [
        'attendance.view', 'attendance.record',
        'results.view', 'classes.view', 'courses.view',
        'students.view', 'fees.view',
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

    // Step 6: Create role-specific records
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
