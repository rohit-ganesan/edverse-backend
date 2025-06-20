import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {FieldValue} from "firebase-admin/firestore";
import {db} from "../lib/firebase";
import {COLLECTIONS} from "../lib/collections";
import {Course, UserProfile} from "../lib/types";
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Creates a new course
 * Only administrators and instructors can create courses
 *
 * @param request.data.courseData - Course data to create
 * @returns Promise<{success: boolean, courseId: string}>
 */
export const createCourse = onCall(async (request) => {
  const {courseData} = request.data;
  const uid = requireAuth(request);

  try {
    // Verify user is authorized to create courses
    const userDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get();
    const userData = userDoc.data() as UserProfile;

    requireRole(userData.role, ["Administrator", "Instructor"], "createCourse");

    const course: Course = {
      ...courseData,
      students: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const courseRef = await db.collection(COLLECTIONS.COURSES).add(course);

    // Update instructor's courses list
    await db.collection(COLLECTIONS.INSTRUCTORS).doc(courseData.instructorId).update({
      courses: FieldValue.arrayUnion(courseRef.id),
      updatedAt: new Date(),
    });

    logger.info(`Course created: ${courseRef.id}`);
    return {success: true, courseId: courseRef.id};
  } catch (error) {
    handleError(error, "createCourse", "Failed to create course");
  }
});
