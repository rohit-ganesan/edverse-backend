import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {db} from "../lib/firebase";
import {COLLECTIONS} from "../lib/collections";
import {UserProfile} from "../lib/types";
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Runs the teacher to instructor migration
 * Only administrators can run migrations
 *
 * @returns Promise<{success: boolean, message: string}>
 */
export const runTeacherToInstructorMigration = onCall(async (request) => {
  const uid = requireAuth(request);

  try {
    // Verify authorization - only administrators can run migrations
    const userDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get();
    const userData = userDoc.data() as UserProfile;

    requireRole(userData.role, ["Administrator"], "runTeacherToInstructorMigration");

    // Import the migration function
    const {migrateTeachersToInstructors} = await import("./migration.js");

    await migrateTeachersToInstructors();

    logger.info("Migration completed successfully");
    return {success: true, message: "Migration from teachers to instructors completed successfully"};
  } catch (error) {
    handleError(error, "runTeacherToInstructorMigration", "Migration failed");
  }
});
