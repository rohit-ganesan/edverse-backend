import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {db} from "../lib/firebase";
import {COLLECTIONS} from "../lib/collections";
import {UserProfile} from "../lib/types";
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Gets all instructors in the system
 * Only administrators can view instructors
 *
 * @returns Promise<{instructors: Instructor[]}>
 */
export const getInstructors = onCall(async (request) => {
  const uid = requireAuth(request);

  try {
    // Verify authorization
    const userDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get();
    const userData = userDoc.data() as UserProfile;

    requireRole(userData.role, ["Administrator"], "getInstructors");

    const instructorsSnapshot = await db.collection(COLLECTIONS.INSTRUCTORS).get();
    const instructors = instructorsSnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    logger.info(`Retrieved ${instructors.length} instructors`);
    return {instructors};
  } catch (error) {
    handleError(error, "getInstructors", "Failed to get instructors");
  }
});
