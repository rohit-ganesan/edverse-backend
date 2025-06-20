import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {db} from "../lib/firebase";
import {COLLECTIONS} from "../lib/collections";
import {UserProfile} from "../lib/types";
import {requireAuth, handleError} from "../lib/errors";

/**
 * Gets courses for the authenticated user based on their role
 * - Instructors: courses they teach
 * - Students: courses they're enrolled in
 * - Administrators: all courses
 *
 * @returns Promise<{courses: Course[]}>
 */
export const getUserCourses = onCall(async (request) => {
  const uid = requireAuth(request);

  try {
    const userDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get();
    const userData = userDoc.data() as UserProfile;

    let courses: any[] = [];

    if (userData.role === "Instructor") {
      // Get courses taught by this instructor
      const coursesSnapshot = await db
        .collection(COLLECTIONS.COURSES)
        .where("instructorId", "==", uid)
        .get();
      courses = coursesSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));
    } else if (userData.role === "Student") {
      // Get courses the student is enrolled in
      const coursesSnapshot = await db
        .collection(COLLECTIONS.COURSES)
        .where("students", "array-contains", uid)
        .get();
      courses = coursesSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));
    } else if (userData.role === "Administrator") {
      // Administrators can see all courses
      const coursesSnapshot = await db.collection(COLLECTIONS.COURSES).get();
      courses = coursesSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));
    }

    logger.info(`Retrieved ${courses.length} courses for user ${uid}`);
    return {courses};
  } catch (error) {
    handleError(error, "getUserCourses", "Failed to get user courses");
  }
});
