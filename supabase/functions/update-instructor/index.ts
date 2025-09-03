import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Update Instructor function started")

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
    const { instructorId, instructorData } = await req.json()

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

    // Authorization: Only admins or the instructor themselves can update
    if (userProfile.role !== 'Administrator' && user.id !== instructorId) {
      return new Response(
        JSON.stringify({ error: 'Insufficient permissions. Only administrators or the instructor themselves can update instructor profiles.' }),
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

    // Prepare update data
    const updateData: any = {
      updated_at: new Date().toISOString(),
    }

    // Map fields from camelCase to snake_case if needed
    if (instructorData.firstName) updateData.first_name = instructorData.firstName
    if (instructorData.first_name) updateData.first_name = instructorData.first_name
    if (instructorData.lastName) updateData.last_name = instructorData.lastName
    if (instructorData.last_name) updateData.last_name = instructorData.last_name
    if (instructorData.email) updateData.email = instructorData.email
    if (instructorData.subjects) updateData.subjects = instructorData.subjects

    // Update the instructor record
    const { data: updatedInstructor, error: updateError } = await supabaseClient
      .from('instructors')
      .update(updateData)
      .eq('id', instructorId)
      .select()
      .single()

    if (updateError) {
      console.error('Error updating instructor:', updateError)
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
        .eq('id', instructorId)

      if (userUpdateError) {
        console.error('Error updating user profile:', userUpdateError)
        // Don't fail the whole operation for this
      }
    }

    console.log(`Instructor updated successfully: ${instructorId}`)

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Instructor updated successfully',
        data: updatedInstructor
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in update-instructor function:', error)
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
