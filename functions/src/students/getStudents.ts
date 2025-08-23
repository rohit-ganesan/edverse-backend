import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {supabase, SupabaseUtils} from "../lib/supabase";
import {TABLES} from "../lib/collections";
import {Student} from "../lib/types";
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Gets all students in the system from Supabase
 * Only administrators and instructors can view students
 *
 * @param request.data.filters - Optional filters (grade, course, search, etc.)
 * @param request.data.pagination - Optional pagination (page, limit)
 * @returns Promise<{students: Student[], total: number}>
 */
export const getStudents = onCall(async (request) => {
  const uid = requireAuth(request);
  const {filters = {}, pagination = {}} = request.data || {};

  try {
    // Verify authorization
    const userProfile = await SupabaseUtils.getUserProfile(uid);
    requireRole(userProfile.role, ["Administrator", "Instructor"], "getStudents");

    let query = supabase.from(TABLES.STUDENTS).select("*", {count: "exact"});

    // Apply filters
    if (filters.grade) {
      query = query.eq("grade", filters.grade);
    }

    if (filters.course_id) {
      query = query.contains("enrolled_courses", [filters.course_id]);
    }

    if (filters.search) {
      const searchTerm = filters.search.toLowerCase();
      query = query.or(`first_name.ilike.%${searchTerm}%,last_name.ilike.%${searchTerm}%,email.ilike.%${searchTerm}%`);
    }

    // For instructors, only show students in their courses
    if (userProfile.role === "Instructor") {
      // First get the instructor's courses
      const {data: instructorCourses, error: coursesError} = await supabase
        .from(TABLES.COURSES)
        .select("id")
        .eq("instructor_id", uid);

      if (coursesError) {
        logger.error("Error fetching instructor courses:", coursesError);
        throw coursesError;
      }

      const courseIds = instructorCourses?.map(course => course.id) || [];
      
      if (courseIds.length > 0) {
        // Filter students who are enrolled in at least one of the instructor's courses
        query = query.or(
          courseIds.map(courseId => `enrolled_courses.cs.{${courseId}}`).join(",")
        );
      } else {
        // If instructor has no courses, return empty result
        return {students: [], total: 0};
      }
    }

    // Apply pagination
    const page = pagination.page || 1;
    const limit = pagination.limit || 50;
    const offset = (page - 1) * limit;

    query = query
      .order(pagination.sortBy || "created_at", {
        ascending: pagination.sortOrder !== "desc"
      })
      .range(offset, offset + limit - 1);

    const {data: students, error, count} = await query;

    if (error) {
      logger.error("Error fetching students:", error);
      throw error;
    }

    // Enhance student data with additional information if needed
    const enhancedStudents = await Promise.all(
      (students || []).map(async (student: Student) => {
        // Get course names for enrolled courses
        if (student.enrolled_courses && student.enrolled_courses.length > 0) {
          const {data: courses} = await supabase
            .from(TABLES.COURSES)
            .select("id, title")
            .in("id", student.enrolled_courses);

          return {
            ...student,
            course_details: courses || []
          };
        }
        return student;
      })
    );

    logger.info(`Retrieved ${enhancedStudents.length} students for user ${uid} (role: ${userProfile.role})`);
    return {
      students: enhancedStudents,
      total: count || 0,
      page,
      limit,
      userRole: userProfile.role
    };
  } catch (error) {
    handleError(error, "getStudents", "Failed to get students");
  }
});