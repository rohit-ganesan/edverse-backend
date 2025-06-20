import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {db} from "../lib/firebase";
import {COLLECTIONS} from "../lib/collections";
import {DashboardStats} from "../lib/types";
import {requireAuth, handleError} from "../lib/errors";

/**
 * Gets dashboard statistics for the system
 * Returns counts of students, instructors, courses, and admins
 *
 * @returns Promise<{stats: DashboardStats}>
 */
export const getDashboardStats = onCall(async (request) => {
  const uid = requireAuth(request);

  try {
    const [studentsSnapshot, instructorsSnapshot, coursesSnapshot, adminsSnapshot] = await Promise.all([
      db.collection(COLLECTIONS.STUDENTS).get(),
      db.collection(COLLECTIONS.INSTRUCTORS).get(),
      db.collection(COLLECTIONS.COURSES).get(),
      db.collection(COLLECTIONS.USERS).where("role", "==", "Administrator").get(),
    ]);

    const stats: DashboardStats = {
      totalStudents: studentsSnapshot.size,
      totalInstructors: instructorsSnapshot.size,
      totalCourses: coursesSnapshot.size,
      totalAdmins: adminsSnapshot.size,
    };

    logger.info(`Dashboard stats retrieved for user ${uid}`, stats);
    return {stats};
  } catch (error) {
    handleError(error, "getDashboardStats", "Failed to get dashboard statistics");
  }
});
