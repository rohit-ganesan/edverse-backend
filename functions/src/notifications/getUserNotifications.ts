import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {db} from "../lib/firebase";
import {COLLECTIONS} from "../lib/collections";
import {UserProfile} from "../lib/types";
import {requireAuth, handleError} from "../lib/errors";

/**
 * Gets notifications for the authenticated user
 * Returns notifications targeted to user's role or "all"
 *
 * @returns Promise<{notifications: Notification[]}>
 */
export const getUserNotifications = onCall(async (request) => {
  const uid = requireAuth(request);

  try {
    const userDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get();
    let userRole = "all"; // Default role if no profile exists

    if (userDoc.exists) {
      const userData = userDoc.data() as UserProfile;
      userRole = userData.role;
    } else {
      // Create a default user profile if it doesn't exist
      const defaultProfile: UserProfile = {
        firstName: "New",
        lastName: "User",
        address: "",
        role: "Student", // Default role
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection(COLLECTIONS.USERS).doc(uid).set(defaultProfile);
      userRole = defaultProfile.role;
      logger.info(`Created default profile for user: ${uid}`);
    }

    // Simplified query while indexes are building - just get recent notifications
    try {
      // Try the complex query first (with indexes)
      const notificationsSnapshot = await db.collection(COLLECTIONS.NOTIFICATIONS)
        .where("isActive", "==", true)
        .where("targetRole", "in", [userRole, "all"])
        .orderBy("createdAt", "desc")
        .limit(10)
        .get();

      const notifications = notificationsSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      return {notifications};
    } catch (indexError) {
      logger.warn("Index not ready, using fallback query", indexError);

      // Fallback: simple query without complex filtering
      const notificationsSnapshot = await db.collection(COLLECTIONS.NOTIFICATIONS)
        .where("isActive", "==", true)
        .orderBy("createdAt", "desc")
        .limit(10)
        .get();

      // Filter in memory for now
      const allNotifications = notificationsSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      const filteredNotifications = allNotifications.filter((notification: any) =>
        notification.targetRole === "all" || notification.targetRole === userRole
      );

      return {notifications: filteredNotifications};
    }
  } catch (error) {
    handleError(error, "getUserNotifications", "Failed to get notifications");
  }
});
