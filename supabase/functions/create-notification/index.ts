import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

console.log("Create Notification function started")

interface NotificationData {
  title: string;
  message: string;
  type?: 'info' | 'success' | 'warning' | 'error';
  targetRole?: 'Administrator' | 'Instructor' | 'Student' | 'Parent' | 'all';
  targetUsers?: string[];
  priority?: 'low' | 'medium' | 'high';
  expiresAt?: string;
}

interface Notification {
  title: string;
  message: string;
  type: string;
  target_role: string;
  target_users: string[] | null;
  created_by: string;
  is_active: boolean;
  priority: string;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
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
    const {
      title,
      message,
      type = 'info',
      targetRole = 'all',
      targetUsers,
      priority = 'medium',
      expiresAt
    }: NotificationData = await req.json()

    // Validate required fields
    if (!title || !message) {
      return new Response(
        JSON.stringify({ error: 'Title and message are required' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Validate type
    const validTypes = ['info', 'success', 'warning', 'error']
    if (!validTypes.includes(type)) {
      return new Response(
        JSON.stringify({ error: 'Invalid notification type. Must be one of: info, success, warning, error' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Validate target role
    const validRoles = ['Administrator', 'Instructor', 'Student', 'Parent', 'all']
    if (!validRoles.includes(targetRole)) {
      return new Response(
        JSON.stringify({ error: 'Invalid target role. Must be one of: Administrator, Instructor, Student, Parent, all' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Validate priority
    const validPriorities = ['low', 'medium', 'high']
    if (!validPriorities.includes(priority)) {
      return new Response(
        JSON.stringify({ error: 'Invalid priority. Must be one of: low, medium, high' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check user authorization - only administrators can create system-wide notifications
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
        JSON.stringify({ error: 'Insufficient permissions. Only administrators can create notifications.' }),
        { 
          status: 403, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Validate expiration date if provided
    let expirationDate: string | null = null
    if (expiresAt) {
      try {
        const expDate = new Date(expiresAt)
        if (expDate <= new Date()) {
          return new Response(
            JSON.stringify({ error: 'Expiration date must be in the future' }),
            { 
              status: 400, 
              headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
            }
          )
        }
        expirationDate = expDate.toISOString()
      } catch (error) {
        return new Response(
          JSON.stringify({ error: 'Invalid expiration date format' }),
          { 
            status: 400, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }
    }

    // Validate target users if provided
    if (targetUsers && Array.isArray(targetUsers) && targetUsers.length > 0) {
      // Verify that all target users exist
      const { data: users, error: usersError } = await supabaseClient
        .from('users')
        .select('id')
        .in('id', targetUsers)

      if (usersError) {
        console.error('Error validating target users:', usersError)
        return new Response(
          JSON.stringify({ error: 'Failed to validate target users' }),
          { 
            status: 500, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }

      const foundUserIds = users.map(u => u.id)
      const invalidUsers = targetUsers.filter(id => !foundUserIds.includes(id))
      
      if (invalidUsers.length > 0) {
        return new Response(
          JSON.stringify({ 
            error: 'Some target users not found', 
            invalidUsers 
          }),
          { 
            status: 400, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }
    }

    // Create notification object
    const notification: Notification = {
      title,
      message,
      type,
      target_role: targetRole,
      target_users: targetUsers || null,
      created_by: user.id,
      is_active: true,
      priority,
      expires_at: expirationDate,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }

    // Insert notification into database
    const { data: createdNotification, error: insertError } = await supabaseClient
      .from('notifications')
      .insert(notification)
      .select()
      .single()

    if (insertError) {
      console.error('Error creating notification:', insertError)
      return new Response(
        JSON.stringify({ error: 'Failed to create notification' }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    console.log(`Notification created successfully: ${createdNotification.id}`, {
      title,
      type,
      targetRole,
      targetUsersCount: targetUsers?.length || 0,
      priority,
      createdBy: user.id
    })

    // TODO: In a real implementation, you might want to trigger real-time notifications here
    // This could involve:
    // - Sending push notifications
    // - Sending emails
    // - Triggering webhooks
    // - Broadcasting to real-time subscribers

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Notification created successfully',
        data: {
          notificationId: createdNotification.id,
          title: createdNotification.title,
          type: createdNotification.type,
          targetRole: createdNotification.target_role,
          priority: createdNotification.priority,
          createdAt: createdNotification.created_at,
          expiresAt: createdNotification.expires_at
        }
      }),
      { 
        status: 201, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in create-notification function:', error)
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