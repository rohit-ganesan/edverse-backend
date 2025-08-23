import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {supabase, SupabaseUtils} from "../lib/supabase";
import {TABLES} from "../lib/collections";
import {Course} from "../lib/types";
import {requireAuth, handleError} from "../lib/errors";

/**
 * Gets courses for the authenticated user based on their role using Supabase
 * - Instructors: courses they teach
 * - Students: courses they're enrolled in
 * - Administrators: all courses
 *
 * @param request.data.filters - Optional filters (active, subject, etc.)
 * @returns Promise<{courses: Course[]}>
 */
export const getUserCourses = onCall(async (request) => {
  const uid = requireAuth(request);
  const {filters = {}} = request.data || {};

  try {
    const userProfile = await SupabaseUtils.getUserProfile(uid);
    let courses: Course[] = [];

    if (userProfile.role === "Instructor") {
      // Get courses taught by this instructor
      const {data, error} = await supabase
        .from(TABLES.COURSES)
        .select("*")
        .eq("instructor_id", uid)
        .eq("is_active", filters.active !== false) // Default to active only
        .order("created_at", {ascending: false});

      if (error) {
        logger.error("Error fetching instructor courses:", error);
        throw error;
      }

      courses = data || [];
    } else if (userProfile.role === "Student") {
      // Get courses the student is enrolled in
      const {data, error} = await supabase
        .from(TABLES.COURSES)
        .select("*")
                  .contains("students", [uid])
        .eq("is_active", filters.active !== false)
        .order("created_at", {ascending: false});

      if (error) {
        logger.error("Error fetching student courses:", error);
        throw error;
      }

      courses = data || [];
    } else if (userProfile.role === "Administrator") {
      // Administrators can see all courses
      let query = supabase
        .from(TABLES.COURSES)
        .select("*");

      // Apply filters
      if (filters.active !== false) {
        query = query.eq("is_active", true);
      }
      
      if (filters.subject) {
        query = query.eq("subject", filters.subject);
      }

      if (filters.instructor_id) {
        query = query.eq("instructor_id", filters.instructor_id);
      }

      if (filters.grade) {
        query = query.eq("grade", filters.grade);
      }

      const {data, error} = await query.order("created_at", {ascending: false});

      if (error) {
        logger.error("Error fetching all courses:", error);
        throw error;
      }

      courses = data || [];
    }

    // Apply additional client-side filters if needed
    if (filters.search) {
      const searchTerm = filters.search.toLowerCase();
            courses = courses.filter(course =>
        course.name.toLowerCase().includes(searchTerm) ||
        course.description.toLowerCase().includes(searchTerm) ||
        course.subject.toLowerCase().includes(searchTerm)
      );
    }

    logger.info(`Retrieved ${courses.length} courses for user ${uid} (role: ${userProfile.role})`);
    return {courses, userRole: userProfile.role};
  } catch (error) {
    handleError(error, "getUserCourses", "Failed to get user courses");
  }
});