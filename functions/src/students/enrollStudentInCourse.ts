import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {supabase, SupabaseUtils} from "../lib/supabase";
import {TABLES} from "../lib/collections";
// UserProfile import removed - using SupabaseUtils.getUserProfile instead
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Enrolls a student in a course using Supabase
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
    const userProfile = await SupabaseUtils.getUserProfile(uid);
    requireRole(userProfile.role, ["Administrator", "Instructor"], "enrollStudentInCourse");

    // For instructors, verify they own the course
    if (userProfile.role === "Instructor") {
      const {data: course, error: courseCheckError} = await supabase
        .from(TABLES.COURSES)
        .select("instructor_id")
        .eq("id", courseId)
        .single();

      if (courseCheckError || !course) {
        throw new Error("Course not found");
      }

      if (course.instructor_id !== uid) {
        throw new Error("Instructors can only enroll students in their own courses");
      }
    }

    // Check if course exists and get current enrollment
    const {data: course, error: courseError} = await supabase
      .from(TABLES.COURSES)
      .select("*")
      .eq("id", courseId)
      .single();

    if (courseError || !course) {
      throw new Error("Course not found");
    }

    // Check if student exists
    const {data: student, error: studentError} = await supabase
      .from(TABLES.STUDENTS)
      .select("*")
      .eq("id", studentId)
      .single();

    if (studentError || !student) {
      throw new Error("Student not found");
    }

    // Check if student is already enrolled
    const currentEnrolledStudents = course.students || [];
    if (currentEnrolledStudents.includes(studentId)) {
      return {
        success: true,
        message: "Student is already enrolled in this course",
        alreadyEnrolled: true
      };
    }

    // Check course capacity
    if (course.max_students && currentEnrolledStudents.length >= course.max_students) {
      throw new Error("Course has reached maximum capacity");
    }

    // Use the utility function to handle enrollment
    await SupabaseUtils.enrollStudentInCourse(studentId, courseId);

    // Log the enrollment
    logger.info(`Student ${studentId} enrolled in course ${courseId} by ${uid}`);

    // Optionally create a notification
    try {
      await supabase
        .from(TABLES.NOTIFICATIONS)
        .insert({
          title: "Course Enrollment",
          message: `You have been enrolled in ${course.title}`,
          type: "info",
          target_role: "Student",
          target_users: [studentId],
          created_by: uid,
          is_active: true,
          priority: "medium",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
    } catch (notificationError) {
      logger.warn("Failed to create enrollment notification:", notificationError);
      // Don't fail the enrollment for notification errors
    }

    return {
      success: true,
      message: `Student successfully enrolled in ${course.title}`,
      courseTitle: course.title,
      studentName: `${student.first_name} ${student.last_name}`
    };
  } catch (error) {
    handleError(error, "enrollStudentInCourse", "Failed to enroll student in course");
  }
});