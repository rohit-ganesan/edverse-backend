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
  class_ids: string[];
  student_ids: string[];
  permissions: any;
  metadata: any;
  joined_at: string;
  updated_at: string;
  last_accessed: string;
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Create a Supabase client with service role (no auth required)
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Get the request data
    const { userId, userData }: { userId: string; userData: UserData } = await req.json()
    
    if (!userId || !userData) {
      throw new Error('User ID and user data are required')
    }

    console.log('Creating user profile during signup for:', userId)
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

    // Step 2: Validate and map role
    // STRICT role mapping - only accept exact role values from StepByStepSignUpForm
    const validRoles = ['owner', 'admin', 'teacher', 'student', 'parent'];
    const tenantRole = validRoles.includes(userData.role) ? userData.role : 'student';
    
    if (!validRoles.includes(userData.role)) {
      console.warn(`Invalid role received: ${userData.role}, defaulting to 'student'`);
    }

    // Step 3: Create user profile in users table
    const { data: userProfile, error: userError } = await supabaseClient
      .from('users')
      .insert({
        id: userId,
        email: userData.email,
        first_name: userData.first_name,
        last_name: userData.last_name,
        address: userData.address || '',
        role: tenantRole // Use the same role value for both tables
      })
      .select()
      .single()

    if (userError) {
      console.error('Error creating user profile:', userError)
      throw new Error(`Failed to create user profile: ${userError.message}`)
    }

    console.log('Created user profile:', userProfile)

    // Step 4: Create tenant membership
    const { data: tenantMember, error: memberError } = await supabaseClient
      .from('tenant_members')
      .insert({
        tenant_id: tenantId,
        user_id: userId,
        role: tenantRole, // Use the same role value for both tables
        status: 'active',
        class_ids: [],
        student_ids: [],
        permissions: {},
        metadata: {},
        joined_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_accessed: new Date().toISOString()
      })
      .select()
      .single()

    if (memberError) {
      console.error('Error creating tenant member:', memberError)
      throw new Error(`Failed to create tenant member: ${memberError.message}`)
    }

    console.log('Created tenant member:', tenantMember)

    // Step 5: Create role-specific records
    if (userData.role === 'teacher') {
      const { error: instructorError } = await supabaseClient
        .from('instructors')
        .insert({
          user_id: userId,
          subjects: userData.subjects || [],
          department: '',
          hire_date: new Date().toISOString(),
          status: 'active',
          metadata: {}
        })

      if (instructorError) {
        console.error('Error creating instructor record:', instructorError)
        // Don't throw - this is not critical
      }
    } else if (userData.role === 'student') {
      const { error: studentError } = await supabaseClient
        .from('students')
        .insert({
          user_id: userId,
          grade: userData.grade || '',
          parent_email: userData.parent_email || '',
          enrollment_date: new Date().toISOString(),
          status: 'active',
          metadata: {}
        })

      if (studentError) {
        console.error('Error creating student record:', studentError)
        // Don't throw - this is not critical
      }
    }

    console.log('Successfully created complete user profile during signup')

    return new Response(
      JSON.stringify({
        success: true,
        userProfile,
        tenantMember,
        message: 'User profile created successfully during signup'
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    )

  } catch (error) {
    console.error('Error in create-user-profile-signup:', error)
    
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        message: 'Failed to create user profile during signup'
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      }
    )
  }
})
