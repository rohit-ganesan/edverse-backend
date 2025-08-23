import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {supabase, SupabaseUtils} from "../lib/supabase";
import {TABLES} from "../lib/collections";
import {Instructor} from "../lib/types";
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Gets all instructors in the system from Supabase
 * Only administrators can view all instructors, instructors can view other instructors
 *
 * @param request.data.filters - Optional filters (subject, department, search, etc.)
 * @param request.data.pagination - Optional pagination (page, limit)
 * @returns Promise<{instructors: Instructor[], total: number}>
 */
export const getInstructors = onCall(async (request) => {
  const uid = requireAuth(request);
  const {filters = {}, pagination = {}} = request.data || {};

  try {
    // Verify authorization
    const userProfile = await SupabaseUtils.getUserProfile(uid);
    requireRole(userProfile.role, ["Administrator", "Instructor"], "getInstructors");

    let query = supabase.from(TABLES.INSTRUCTORS).select("*", {count: "exact"});

    // Apply filters
    if (filters.subject) {
      query = query.contains("subjects", [filters.subject]);
    }

    if (filters.department) {
      query = query.eq("department", filters.department);
    }

    if (filters.search) {
      const searchTerm = filters.search.toLowerCase();
      query = query.or(`first_name.ilike.%${searchTerm}%,last_name.ilike.%${searchTerm}%,email.ilike.%${searchTerm}%`);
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

    const {data: instructors, error, count} = await query;

    if (error) {
      logger.error("Error fetching instructors:", error);
      throw error;
    }

    // Enhance instructor data with additional information
    const enhancedInstructors = await Promise.all(
      (instructors || []).map(async (instructor: Instructor) => {
        // Get course details for assigned courses
        if (instructor.courses && instructor.courses.length > 0) {
          const {data: courses} = await supabase
            .from(TABLES.COURSES)
            .select("id, name, subject, students")
            .in("id", instructor.courses);

          // Calculate total students across all courses
          const totalStudents = courses?.reduce((total, course) => {
            return total + (course.students?.length || 0);
          }, 0) || 0;

          return {
            ...instructor,
            course_details: courses || [],
            total_students: totalStudents
          };
        }
        return {
          ...instructor,
          course_details: [],
          total_students: 0
        };
      })
    );

    // For non-admin users, filter out sensitive information
    const filteredInstructors = userProfile.role === "Administrator" 
      ? enhancedInstructors
      : enhancedInstructors.map(instructor => ({
          id: instructor.id,
          first_name: instructor.first_name,
          last_name: instructor.last_name,
          email: instructor.email,
          subjects: instructor.subjects,
          department: instructor.department,
          course_details: instructor.course_details,
          total_students: instructor.total_students
        }));

    logger.info(`Retrieved ${filteredInstructors.length} instructors for user ${uid} (role: ${userProfile.role})`);
    return {
      instructors: filteredInstructors,
      total: count || 0,
      page,
      limit,
      userRole: userProfile.role
    };
  } catch (error) {
    handleError(error, "getInstructors", "Failed to get instructors");
  }
});