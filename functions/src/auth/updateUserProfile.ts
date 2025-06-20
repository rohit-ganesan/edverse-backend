import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {db} from "../lib/firebase";
import {COLLECTIONS} from "../lib/collections";
import {UserProfile} from "../lib/types";
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Updates a user's profile information
 * Users can update their own profile, or administrators can update any profile
 *
 * @param request.data.userId - ID of user to update
 * @param request.data.profileData - Profile data to update
 * @returns Promise<{success: boolean}>
 */
export const updateUserProfile = onCall(async (request) => {
  const {userId, profileData} = request.data;
  const uid = requireAuth(request);

  try {
    // Users can update their own profile, or check admin privileges for others
    if (uid !== userId) {
      const userDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get();
      const userData = userDoc.data() as UserProfile;

      requireRole(userData.role, ["Administrator"], "updateUserProfile");
    }

    const updateData = {
      ...profileData,
      updatedAt: new Date(),
    };

    await db.collection(COLLECTIONS.USERS).doc(userId).update(updateData);

    logger.info(`User profile updated: ${userId}`);
    return {success: true};
  } catch (error) {
    handleError(error, "updateUserProfile", "Failed to update user profile");
  }
});
