import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Create Instructor function started")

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
    const { instructorData } = await req.json()

    if (!instructorData || !instructorData.email) {
      return new Response(
        JSON.stringify({ error: 'Instructor data with email is required' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Resolve caller's active tenant membership
    const { data: member, error: memberErr } = await supabaseClient
      .from('tenant_members')
      .select('tenant_id, role')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .single()

    if (memberErr || !member) {
      return new Response(
        JSON.stringify({ error: 'Active tenant membership required' }),
        { 
          status: 403, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }
    if (!['owner','admin'].includes(member.role)) {
      return new Response(
        JSON.stringify({ error: 'Only owner/admin can create instructors.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Check if user already exists
    const { data: existingUser, error: userCheckError } = await supabaseClient
      .from('users')
      .select('id, email')
      .eq('email', instructorData.email)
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
      id: instructorData.id || crypto.randomUUID(),
      email: instructorData.email,
      first_name: instructorData.firstName || instructorData.first_name || '',
      last_name: instructorData.lastName || instructorData.last_name || '',
      address: instructorData.address || '',
      role: 'teacher',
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

    // Create instructor-specific record
    const instructorRecordData = {
      id: createdUser.id,
      tenant_id: member.tenant_id,
      first_name: createdUser.first_name,
      last_name: createdUser.last_name,
      email: createdUser.email,
      subjects: instructorData.subjects || [],
      courses: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    const { data: createdInstructor, error: instructorError } = await supabaseClient
      .from('instructors')
      .insert(instructorRecordData)
      .select()
      .single()

    if (instructorError) {
      console.error('Error creating instructor record:', instructorError)
      
      // Rollback user creation
      await supabaseClient
        .from('users')
        .delete()
        .eq('id', createdUser.id)

      return new Response(
        JSON.stringify({ error: instructorError.message }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    console.log(`Instructor created successfully: ${createdInstructor.id}`)

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Instructor created successfully',
        data: {
          user: createdUser,
          instructor: createdInstructor
        }
      }),
      { 
        status: 201, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in create-instructor function:', error)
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
