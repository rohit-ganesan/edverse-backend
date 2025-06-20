import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {FieldValue} from "firebase-admin/firestore";
import {db} from "../lib/firebase";
import {COLLECTIONS} from "../lib/collections";
import {UserProfile} from "../lib/types";
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Enrolls a student in a course
 * Only administrators and instructors can enroll students
 *
 * @param request.data.studentId - ID of student to enroll
 * @param request.data.courseId - ID of course to enroll in
 * @returns Promise<{success: boolean}>
 */
export const enrollStudentInCourse = onCall(async (request) => {
  const {studentId, courseId} = request.data;
  const uid = requireAuth(request);

  try {
    // Verify authorization
    const userDoc = await db.collection(COLLECTIONS.USERS).doc(uid).get();
    const userData = userDoc.data() as UserProfile;

    requireRole(userData.role, ["Administrator", "Instructor"], "enrollStudentInCourse");

    // Check if course exists
    const courseDoc = await db.collection(COLLECTIONS.COURSES).doc(courseId).get();
    if (!courseDoc.exists) {
      throw new Error("Course not found");
    }

    // Check if student exists
    const studentDoc = await db.collection(COLLECTIONS.STUDENTS).doc(studentId).get();
    if (!studentDoc.exists) {
      throw new Error("Student not found");
    }

    // Add student to course
    await db.collection(COLLECTIONS.COURSES).doc(courseId).update({
      students: FieldValue.arrayUnion(studentId),
      updatedAt: new Date(),
    });

    // Add course to student's enrolled courses
    await db.collection(COLLECTIONS.STUDENTS).doc(studentId).update({
      enrolledCourses: FieldValue.arrayUnion(courseId),
      updatedAt: new Date(),
    });

    logger.info(`Student ${studentId} enrolled in course ${courseId}`);
    return {success: true};
  } catch (error) {
    handleError(error, "enrollStudentInCourse", "Failed to enroll student in course");
  }
});
