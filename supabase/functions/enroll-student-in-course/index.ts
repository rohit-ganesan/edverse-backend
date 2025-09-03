import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Enroll Student in Course function started")

interface EnrollmentData {
  studentId: string;
  courseId: string;
}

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
    const { studentId, courseId }: EnrollmentData = await req.json()

    if (!studentId || !courseId) {
      return new Response(
        JSON.stringify({ error: 'Student ID and Course ID are required' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check user authorization - only administrators and instructors can enroll students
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

    if (!['Administrator', 'Instructor'].includes(userProfile.role)) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions. Only administrators and instructors can enroll students.' }),
        { 
          status: 403, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // If user is an instructor, verify they teach this course
    if (userProfile.role === 'Instructor') {
      const { data: course, error: courseError } = await supabaseClient
        .from('courses')
        .select('instructor_id')
        .eq('id', courseId)
        .single()

      if (courseError || !course) {
        return new Response(
          JSON.stringify({ error: 'Course not found' }),
          { 
            status: 404, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }

      if (course.instructor_id !== user.id) {
        return new Response(
          JSON.stringify({ error: 'You can only enroll students in courses you teach' }),
          { 
            status: 403, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }
    }

    // Verify student exists
    const { data: student, error: studentError } = await supabaseClient
      .from('students')
      .select('id, enrolled_courses')
      .eq('id', studentId)
      .single()

    if (studentError || !student) {
      return new Response(
        JSON.stringify({ error: 'Student not found' }),
        { 
          status: 404, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Verify course exists and get current students
    const { data: course, error: courseError } = await supabaseClient
      .from('courses')
      .select('id, name, students, max_students')
      .eq('id', courseId)
      .single()

    if (courseError || !course) {
      return new Response(
        JSON.stringify({ error: 'Course not found' }),
        { 
          status: 404, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check if student is already enrolled
    const currentStudents = course.students || []
    if (currentStudents.includes(studentId)) {
      return new Response(
        JSON.stringify({ 
          success: false, 
          message: 'Student is already enrolled in this course',
          data: {
            studentId,
            courseId,
            courseName: course.name
          }
        }),
        { 
          status: 200, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check if course has reached maximum capacity
    if (course.max_students && currentStudents.length >= course.max_students) {
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: 'Course has reached maximum capacity',
          data: {
            maxStudents: course.max_students,
            currentEnrollment: currentStudents.length
          }
        }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Add student to course
    const updatedStudents = [...currentStudents, studentId]
    const { error: courseUpdateError } = await supabaseClient
      .from('courses')
      .update({
        students: updatedStudents,
        updated_at: new Date().toISOString()
      })
      .eq('id', courseId)

    if (courseUpdateError) {
      console.error('Error updating course enrollment:', courseUpdateError)
      return new Response(
        JSON.stringify({ error: 'Failed to update course enrollment' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Add course to student's enrolled courses
    const currentCourses = student.enrolled_courses || []
    const updatedCourses = currentCourses.includes(courseId) 
      ? currentCourses 
      : [...currentCourses, courseId]

    const { error: studentUpdateError } = await supabaseClient
      .from('students')
      .update({
        enrolled_courses: updatedCourses,
        updated_at: new Date().toISOString()
      })
      .eq('id', studentId)

    if (studentUpdateError) {
      console.error('Error updating student enrollment:', studentUpdateError)
      
      // Rollback course update
      await supabaseClient
        .from('courses')
        .update({
          students: currentStudents,
          updated_at: new Date().toISOString()
        })
        .eq('id', courseId)

      return new Response(
        JSON.stringify({ error: 'Failed to update student enrollment' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    console.log(`Successfully enrolled student ${studentId} in course ${courseId}`)

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Student successfully enrolled in course',
        data: {
          studentId,
          courseId,
          courseName: course.name,
          totalEnrolled: updatedStudents.length,
          maxStudents: course.max_students
        }
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in enroll-student-in-course function:', error)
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