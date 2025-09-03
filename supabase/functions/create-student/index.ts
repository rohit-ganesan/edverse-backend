import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Create Student function started")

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

    // Parse request body
    const { studentData } = await req.json()

    if (!studentData || !studentData.email) {
      return new Response(
        JSON.stringify({ error: 'Student data with email is required' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check user authorization - only administrators can create students
    const { data: userProfile, error: profileError } = await supabaseClient
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single()

    if (profileError || !userProfile) {
      return new Response(
        JSON.stringify({ error: 'User profile not found' }),
        { 
          status: 404, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    if (userProfile.role !== 'Administrator') {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions. Only administrators can create students.' }),
        { 
          status: 403, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check if user already exists
    const { data: existingUser, error: userCheckError } = await supabaseClient
      .from('users')
      .select('id, email')
      .eq('email', studentData.email)
      .single()

    if (existingUser) {
      return new Response(
        JSON.stringify({ error: 'User with this email already exists' }),
        { 
          status: 409, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Create user profile first
    const userProfileData = {
      id: studentData.id || crypto.randomUUID(),
      email: studentData.email,
      first_name: studentData.firstName || studentData.first_name || '',
      last_name: studentData.lastName || studentData.last_name || '',
      address: studentData.address || '',
      role: 'Student',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    const { data: createdUser, error: userError } = await supabaseClient
      .from('users')
      .insert(userProfileData)
      .select()
      .single()

    if (userError) {
      console.error('Error creating user profile:', userError)
      return new Response(
        JSON.stringify({ error: userError.message }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Create student-specific record
    const studentRecordData = {
      id: createdUser.id,
      first_name: createdUser.first_name,
      last_name: createdUser.last_name,
      email: createdUser.email,
      grade: studentData.grade || '',
      parent_email: studentData.parentEmail || studentData.parent_email || null,
      enrolled_courses: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    const { data: createdStudent, error: studentError } = await supabaseClient
      .from('students')
      .insert(studentRecordData)
      .select()
      .single()

    if (studentError) {
      console.error('Error creating student record:', studentError)
      
      // Rollback user creation
      await supabaseClient
        .from('users')
        .delete()
        .eq('id', createdUser.id)

      return new Response(
        JSON.stringify({ error: studentError.message }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    console.log(`Student created successfully: ${createdStudent.id}`)

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Student created successfully',
        data: {
          user: createdUser,
          student: createdStudent
        }
      }),
      { 
        status: 201, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in create-student function:', error)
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
