import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {supabase, SupabaseUtils} from "../lib/supabase";
import {TABLES} from "../lib/collections";
import {Course} from "../lib/types";
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Creates a new course in Supabase
 * Only administrators and instructors can create courses
 *
 * @param request.data.courseData - Course data to create
 * @returns Promise<{success: boolean, courseId: string, data: Course}>
 */
export const createCourse = onCall(async (request) => {
  const {courseData} = request.data;
  const uid = requireAuth(request);

  try {
    // Verify user is authorized to create courses
    const userProfile = await SupabaseUtils.getUserProfile(uid);
    requireRole(userProfile.role, ["Administrator", "Instructor"], "createCourse");

    // Prepare course data with proper field mapping
    const course: Partial<Course> = {
      name: courseData.title || courseData.name, // Support both field names for backward compatibility
      description: courseData.description,
      instructor_id: courseData.instructor_id || courseData.instructorId || uid,
      instructor_name: courseData.instructor_name || courseData.instructorName || 
                      `${userProfile.first_name} ${userProfile.last_name}`,
      subject: courseData.subject,
      grade: courseData.grade,
      students: [], // Changed from enrolled_students to students
      max_students: courseData.max_students || courseData.maxStudents,
      start_date: courseData.start_date || courseData.startDate,
      end_date: courseData.end_date || courseData.endDate,
      is_active: courseData.is_active ?? courseData.isActive ?? true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Create the course
    const {data: createdCourse, error: courseError} = await supabase
      .from(TABLES.COURSES)
      .insert(course)
      .select()
      .single();

    if (courseError) {
      logger.error("Error creating course:", courseError);
      throw courseError;
    }

    // Update instructor's courses list
    const instructor = await supabase
      .from(TABLES.INSTRUCTORS)
      .select("courses")
      .eq("id", course.instructor_id)
      .single();

    if (instructor.data) {
      const updatedCourses = [...(instructor.data.courses || []), createdCourse.id];
      
      const {error: instructorUpdateError} = await supabase
        .from(TABLES.INSTRUCTORS)
        .update({
          courses: updatedCourses,
          updated_at: new Date().toISOString(),
        })
        .eq("id", course.instructor_id);

      if (instructorUpdateError) {
        logger.error("Error updating instructor courses:", instructorUpdateError);
        // Don't fail the whole operation for this
      }
    }

    logger.info(`Course created: ${createdCourse.id}`);
    return {success: true, courseId: createdCourse.id, data: createdCourse};
  } catch (error) {
    handleError(error, "createCourse", "Failed to create course");
  }
});