import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Update Course function started")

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
    const { courseId, courseData } = await req.json()

    if (!courseId) {
      return new Response(
        JSON.stringify({ error: 'Course ID is required' }),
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

    // Check if course exists and get current data
    const { data: existingCourse, error: courseError } = await supabaseClient
      .from('courses')
      .select('*')
      .eq('id', courseId)
      .eq('tenant_id', member.tenant_id)
      .single()

    if (courseError || !existingCourse) {
      return new Response(
        JSON.stringify({ error: 'Course not found' }),
        { 
          status: 404, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Authorization: Only admins or the course instructor can update
    const isAdmin = ['owner','admin'].includes(member.role)
    if (!isAdmin && existingCourse.instructor_id !== user.id) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions. Only administrators or course instructors can update courses.' }),
        { 
          status: 403, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Prepare update data
    const updateData: any = {
      updated_at: new Date().toISOString(),
    }

    // Map fields from camelCase to snake_case if needed
    if (courseData.name) updateData.name = courseData.name
    if (courseData.description) updateData.description = courseData.description
    if (courseData.subject) updateData.subject = courseData.subject
    if (courseData.grade) updateData.grade = courseData.grade
    if (courseData.maxStudents) updateData.max_students = courseData.maxStudents
    if (courseData.max_students) updateData.max_students = courseData.max_students
    if (courseData.startDate) updateData.start_date = courseData.startDate
    if (courseData.start_date) updateData.start_date = courseData.start_date
    if (courseData.endDate) updateData.end_date = courseData.endDate
    if (courseData.end_date) updateData.end_date = courseData.end_date
    if (courseData.isActive !== undefined) updateData.is_active = courseData.isActive
    if (courseData.is_active !== undefined) updateData.is_active = courseData.is_active

    // Update instructor if provided (only admins can change instructor)
    if (courseData.instructorId && isAdmin) {
      updateData.instructor_id = courseData.instructorId
      
      // Get instructor name
      const { data: instructor, error: instructorError } = await supabaseClient
        .from('users')
        .select('first_name, last_name')
        .eq('id', courseData.instructorId)
        .single()

      if (!instructorError && instructor) {
        updateData.instructor_name = `${instructor.first_name} ${instructor.last_name}`
      }
    }

    // Update the course
    const { data: updatedCourse, error: updateError } = await supabaseClient
      .from('courses')
      .update(updateData)
      .eq('id', courseId)
      .select()
      .single()

    if (updateError) {
      console.error('Error updating course:', updateError)
      return new Response(
        JSON.stringify({ error: updateError.message }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    console.log(`Course updated successfully: ${courseId}`)

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Course updated successfully',
        data: updatedCourse
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in update-course function:', error)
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
