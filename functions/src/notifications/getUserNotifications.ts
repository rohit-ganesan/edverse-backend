import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {supabase, SupabaseUtils} from "../lib/supabase";
import {TABLES} from "../lib/collections";
import {Notification} from "../lib/types";
import {requireAuth, handleError} from "../lib/errors";

/**
 * Gets notifications for the authenticated user using Supabase
 * Returns notifications targeted to user's role or specific user
 *
 * @param request.data.limit - Maximum number of notifications to return (default: 20)
 * @param request.data.offset - Offset for pagination (default: 0)
 * @param request.data.includeRead - Include read notifications (default: true)
 * @param request.data.type - Filter by notification type (optional)
 * @returns Promise<{notifications: Notification[], total: number}>
 */
export const getUserNotifications = onCall(async (request) => {
  const uid = requireAuth(request);
  const {
    limit = 20,
    offset = 0,
    // includeRead = true, // Can be implemented later for filtering read/unread
    type,
    priority
  } = request.data || {};

  try {
    const userProfile = await SupabaseUtils.getUserProfile(uid);
    let userRole = userProfile?.role || "Student";

    // Build the query
    let query = supabase
      .from(TABLES.NOTIFICATIONS)
      .select("*", {count: "exact"})
      .eq("is_active", true);

    // Filter by target role or specific user
    query = query.or(`target_role.eq.${userRole},target_role.eq.all,target_users.cs.{${uid}}`);

    // Apply optional filters
    if (type) {
      query = query.eq("type", type);
    }

    if (priority) {
      query = query.eq("priority", priority);
    }

    // Filter by expiration date
    query = query.or("expires_at.is.null,expires_at.gt." + new Date().toISOString());

    // Apply pagination and ordering
    query = query
      .order("created_at", {ascending: false})
      .range(offset, offset + limit - 1);

    const {data: notifications, error, count} = await query;

    if (error) {
      logger.error("Error fetching notifications:", error);
      throw error;
    }

    // Enhance notifications with read status (if we implement a read tracking system)
    const enhancedNotifications = (notifications || []).map((notification: Notification) => ({
      ...notification,
      // For now, we'll assume all notifications are unread
      // In a real system, you'd check against a user_notification_read table
      isRead: false,
      isTargetedToUser: notification.target_users?.includes(uid) || false
    }));

    // Get some statistics
    const stats = {
      total: count || 0,
      unread: enhancedNotifications.filter(n => !n.isRead).length,
      byType: enhancedNotifications.reduce((acc, n) => {
        acc[n.type] = (acc[n.type] || 0) + 1;
        return acc;
      }, {} as Record<string, number>),
      byPriority: enhancedNotifications.reduce((acc, n) => {
        acc[n.priority] = (acc[n.priority] || 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    };

    logger.info(`Retrieved ${enhancedNotifications.length} notifications for user ${uid} (role: ${userRole})`);
    
    return {
      notifications: enhancedNotifications,
      total: count || 0,
      stats,
      userRole,
      pagination: {
        limit,
        offset,
        hasMore: (count || 0) > offset + limit
      }
    };
  } catch (error) {
    handleError(error, "getUserNotifications", "Failed to get notifications");
  }
});