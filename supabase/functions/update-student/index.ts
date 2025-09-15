import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Update Student function started")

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
    const { studentId, studentData } = await req.json()

    if (!studentId) {
      return new Response(
        JSON.stringify({ error: 'Student ID is required' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Resolve caller's active tenant membership and role
    const { data: member, error: memberErr } = await supabaseClient
      .from('tenant_members')
      .select('tenant_id, role, status')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .single()

    if (memberErr || !member) {
      return new Response(
        JSON.stringify({ error: 'Active tenant membership required' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Check if student exists
    const { data: existingStudent, error: studentError } = await supabaseClient
      .from('students')
      .select('*')
      .eq('id', studentId)
      .eq('tenant_id', member.tenant_id)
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

    // Prepare update data
    const updateData: any = {
      updated_at: new Date().toISOString(),
    }

    // Map fields from camelCase to snake_case if needed
    if (studentData.firstName) updateData.first_name = studentData.firstName
    if (studentData.first_name) updateData.first_name = studentData.first_name
    if (studentData.lastName) updateData.last_name = studentData.lastName
    if (studentData.last_name) updateData.last_name = studentData.last_name
    if (studentData.email) updateData.email = studentData.email
    if (studentData.grade) updateData.grade = studentData.grade
    if (studentData.parentEmail) updateData.parent_email = studentData.parentEmail
    if (studentData.parent_email) updateData.parent_email = studentData.parent_email

    // Authorization: owner/admin or the student themself
    const isAdmin = ['owner','admin'].includes(member.role)
    const isSelf = user.id === studentId
    if (!isAdmin && !isSelf) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Update the student record
    const { data: updatedStudent, error: updateError } = await supabaseClient
      .from('students')
      .update(updateData)
      .eq('id', studentId)
      .eq('tenant_id', member.tenant_id)
      .select()
      .single()

    if (updateError) {
      console.error('Error updating student:', updateError)
      return new Response(
        JSON.stringify({ error: updateError.message }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Also update the user profile if name/email changed
    const userUpdateData: any = {
      updated_at: new Date().toISOString(),
    }

    if (updateData.first_name) userUpdateData.first_name = updateData.first_name
    if (updateData.last_name) userUpdateData.last_name = updateData.last_name
    if (updateData.email) userUpdateData.email = updateData.email

    if (Object.keys(userUpdateData).length > 1) { // More than just updated_at
      const { error: userUpdateError } = await supabaseClient
        .from('users')
        .update(userUpdateData)
        .eq('id', studentId)

      if (userUpdateError) {
        console.error('Error updating user profile:', userUpdateError)
        // Don't fail the whole operation for this
      }
    }

    console.log(`Student updated successfully: ${studentId}`)

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Student updated successfully',
        data: updatedStudent
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in update-student function:', error)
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
