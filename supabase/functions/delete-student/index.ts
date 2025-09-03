import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Delete Student function started")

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
    const { studentId } = await req.json()

    if (!studentId) {
      return new Response(
        JSON.stringify({ error: 'Student ID is required' }),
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

    // Only administrators can delete students
    if (userProfile.role !== 'Administrator') {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions. Only administrators can delete students.' }),
        { 
          status: 403, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check if student exists
    const { data: existingStudent, error: studentError } = await supabaseClient
      .from('students')
      .select('*')
      .eq('id', studentId)
      .single()

    if (studentError || !existingStudent) {
      return new Response(
        JSON.stringify({ error: 'Student not found' }),
        { 
          status: 404, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check if student is enrolled in any courses
    if (existingStudent.enrolled_courses && existingStudent.enrolled_courses.length > 0) {
      return new Response(
        JSON.stringify({ 
          error: 'Cannot delete student enrolled in courses. Please unenroll from all courses first.',
          enrolledCourses: existingStudent.enrolled_courses.length
        }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Delete student record first
    const { error: deleteStudentError } = await supabaseClient
      .from('students')
      .delete()
      .eq('id', studentId)

    if (deleteStudentError) {
      console.error('Error deleting student record:', deleteStudentError)
      return new Response(
        JSON.stringify({ error: deleteStudentError.message }),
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
      .eq('id', studentId)

    if (deleteUserError) {
      console.error('Error deleting user profile:', deleteUserError)
      // Don't fail the whole operation, but log the error
    }

    console.log(`Student deleted successfully: ${studentId}`)

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Student deleted successfully',
        data: {
          studentId,
          studentName: `${existingStudent.first_name} ${existingStudent.last_name}`
        }
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in delete-student function:', error)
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
