import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Update Notification function started")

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
    const { notificationId, notificationData } = await req.json()

    if (!notificationId) {
      return new Response(
        JSON.stringify({ error: 'Notification ID is required' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check user authorization - only administrators can update notifications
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
        JSON.stringify({ error: 'Insufficient permissions. Only administrators can update notifications.' }),
        { 
          status: 403, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check if notification exists
    const { data: existingNotification, error: notificationError } = await supabaseClient
      .from('notifications')
      .select('*')
      .eq('id', notificationId)
      .single()

    if (notificationError || !existingNotification) {
      return new Response(
        JSON.stringify({ error: 'Notification not found' }),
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
    if (notificationData.title) updateData.title = notificationData.title
    if (notificationData.message) updateData.message = notificationData.message
    if (notificationData.type) updateData.type = notificationData.type
    if (notificationData.targetRole) updateData.target_role = notificationData.targetRole
    if (notificationData.target_role) updateData.target_role = notificationData.target_role
    if (notificationData.targetUsers) updateData.target_users = notificationData.targetUsers
    if (notificationData.target_users) updateData.target_users = notificationData.target_users
    if (notificationData.isActive !== undefined) updateData.is_active = notificationData.isActive
    if (notificationData.is_active !== undefined) updateData.is_active = notificationData.is_active
    if (notificationData.priority) updateData.priority = notificationData.priority
    if (notificationData.expiresAt) updateData.expires_at = notificationData.expiresAt
    if (notificationData.expires_at) updateData.expires_at = notificationData.expires_at

    // Validate notification type
    if (updateData.type) {
      const validTypes = ['info', 'success', 'warning', 'error']
      if (!validTypes.includes(updateData.type)) {
        return new Response(
          JSON.stringify({ error: 'Invalid notification type' }),
          { 
            status: 400, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }
    }

    // Validate target role
    if (updateData.target_role) {
      const validRoles = ['Administrator', 'Instructor', 'Student', 'Parent', 'all']
      if (!validRoles.includes(updateData.target_role)) {
        return new Response(
          JSON.stringify({ error: 'Invalid target role' }),
          { 
            status: 400, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }
    }

    // Validate priority
    if (updateData.priority) {
      const validPriorities = ['low', 'medium', 'high']
      if (!validPriorities.includes(updateData.priority)) {
        return new Response(
          JSON.stringify({ error: 'Invalid priority level' }),
          { 
            status: 400, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }
    }

    // Update the notification
    const { data: updatedNotification, error: updateError } = await supabaseClient
      .from('notifications')
      .update(updateData)
      .eq('id', notificationId)
      .select()
      .single()

    if (updateError) {
      console.error('Error updating notification:', updateError)
      return new Response(
        JSON.stringify({ error: updateError.message }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    console.log(`Notification updated successfully: ${notificationId}`)

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Notification updated successfully',
        data: updatedNotification
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in update-notification function:', error)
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
