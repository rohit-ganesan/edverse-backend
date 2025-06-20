import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {db} from "../lib/firebase";
import {COLLECTIONS} from "../lib/collections";
import {UserProfile, Notification} from "../lib/types";
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Creates a new notification
 * Only administrators can create notifications
 *
 * @param request.data.title - Notification title
 * @param request.data.message - Notification message
 * @param request.data.type - Notification type (info, success, warning, error)
 * @param request.data.targetRole - Target role for notification
 * @returns Promise<{success: boolean, notificationId: string}>
 */
export const createNotification = onCall(async (request) => {
  const {title, message, type, targetRole} = request.data;
  const uid = requireAuth(request);

  try {
    // Verify authorization
    const userDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get();
    const userData = userDoc.data() as UserProfile;

    requireRole(userData.role, ["Administrator"], "createNotification");

    const notification: Notification = {
      title,
      message,
      type: type || "info",
      targetRole: targetRole || "all",
      createdBy: uid,
      createdAt: new Date(),
      isActive: true,
    };

    const notificationRef = await db.collection(COLLECTIONS.NOTIFICATIONS).add(notification);

    logger.info(`Notification created: ${notificationRef.id}`);
    return {success: true, notificationId: notificationRef.id};
  } catch (error) {
    handleError(error, "createNotification", "Failed to create notification");
  }
});
