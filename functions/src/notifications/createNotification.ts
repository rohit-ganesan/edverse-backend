import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {supabase, SupabaseUtils} from "../lib/supabase";
import {TABLES} from "../lib/collections";
import {Notification} from "../lib/types";
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Creates a new notification using Supabase
 * Only administrators can create system-wide notifications
 *
 * @param request.data.title - Notification title
 * @param request.data.message - Notification message
 * @param request.data.type - Notification type (info, success, warning, error)
 * @param request.data.targetRole - Target role for notification
 * @param request.data.targetUsers - Specific user IDs (optional)
 * @param request.data.priority - Notification priority (low, medium, high)
 * @param request.data.expiresAt - Optional expiration date
 * @returns Promise<{success: boolean, notificationId: string}>
 */
export const createNotification = onCall(async (request) => {
  const {
    title,
    message,
    type = "info",
    targetRole = "all",
    targetUsers,
    priority = "medium",
    expiresAt
  } = request.data;
  const uid = requireAuth(request);

  try {
    // Verify authorization
    const userProfile = await SupabaseUtils.getUserProfile(uid);
    requireRole(userProfile.role, ["Administrator"], "createNotification");

    // Validate input
    if (!title || !message) {
      throw new Error("Title and message are required");
    }

    const validTypes = ["info", "success", "warning", "error"];
    if (!validTypes.includes(type)) {
      throw new Error("Invalid notification type");
    }

    const validRoles = ["Administrator", "Instructor", "Student", "Parent", "all"];
    if (!validRoles.includes(targetRole)) {
      throw new Error("Invalid target role");
    }

    const validPriorities = ["low", "medium", "high"];
    if (!validPriorities.includes(priority)) {
      throw new Error("Invalid priority level");
    }

    const notification: Partial<Notification> = {
      title,
      message,
      type,
      target_role: targetRole,
      target_users: targetUsers || null,
      created_by: uid,
      is_active: true,
      priority,
      expires_at: expiresAt || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const {data: createdNotification, error} = await supabase
      .from(TABLES.NOTIFICATIONS)
      .insert(notification)
      .select()
      .single();

    if (error) {
      logger.error("Error creating notification:", error);
      throw error;
    }

    // Log notification creation with details
    logger.info(`Notification created: ${createdNotification.id}`, {
      title,
      type,
      targetRole,
      targetUsers: targetUsers?.length || 0,
      priority,
      createdBy: uid
    });

    // Optionally trigger real-time notifications here
    // This could involve sending push notifications, emails, etc.
    // For now, we'll just log it
    logger.info(`Real-time notification triggered for role: ${targetRole}`);

    return {
      success: true,
      notificationId: createdNotification.id,
      data: createdNotification
    };
  } catch (error) {
    handleError(error, "createNotification", "Failed to create notification");
  }
});