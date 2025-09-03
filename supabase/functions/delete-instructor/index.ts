import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Delete Instructor function started")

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
    const { instructorId } = await req.json()

    if (!instructorId) {
      return new Response(
        JSON.stringify({ error: 'Instructor ID is required' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check user authorization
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

    // Only administrators can delete instructors
    if (userProfile.role !== 'Administrator') {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions. Only administrators can delete instructors.' }),
        { 
          status: 403, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check if instructor exists
    const { data: existingInstructor, error: instructorError } = await supabaseClient
      .from('instructors')
      .select('*')
      .eq('id', instructorId)
      .single()

    if (instructorError || !existingInstructor) {
      return new Response(
        JSON.stringify({ error: 'Instructor not found' }),
        { 
          status: 404, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check if instructor has courses
    if (existingInstructor.courses && existingInstructor.courses.length > 0) {
      return new Response(
        JSON.stringify({ 
          error: 'Cannot delete instructor with active courses. Please reassign or delete courses first.',
          activeCourses: existingInstructor.courses.length
        }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Delete instructor record first
    const { error: deleteInstructorError } = await supabaseClient
      .from('instructors')
      .delete()
      .eq('id', instructorId)

    if (deleteInstructorError) {
      console.error('Error deleting instructor record:', deleteInstructorError)
      return new Response(
        JSON.stringify({ error: deleteInstructorError.message }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Delete user profile
    const { error: deleteUserError } = await supabaseClient
      .from('users')
      .delete()
      .eq('id', instructorId)

    if (deleteUserError) {
      console.error('Error deleting user profile:', deleteUserError)
      // Don't fail the whole operation, but log the error
    }

    console.log(`Instructor deleted successfully: ${instructorId}`)

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Instructor deleted successfully',
        data: {
          instructorId,
          instructorName: `${existingInstructor.first_name} ${existingInstructor.last_name}`
        }
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in delete-instructor function:', error)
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
