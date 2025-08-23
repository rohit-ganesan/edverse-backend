import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {supabase, SupabaseUtils} from "../lib/supabase";
import {TABLES} from "../lib/collections";
import {DashboardStats} from "../lib/types";
import {requireAuth, handleError} from "../lib/errors";

/**
 * Gets dashboard statistics from Supabase
 * Returns counts and analytics data based on user role
 *
 * @param request.data.dateRange - Optional date range for filtering
 * @returns Promise<{stats: DashboardStats}>
 */
export const getDashboardStats = onCall(async (request) => {
  const uid = requireAuth(request);
  // dateRange functionality can be added later if needed
  // const {dateRange} = request.data || {};

  try {
    const userProfile = await SupabaseUtils.getUserProfile(uid);
    
    // Get basic statistics using utility function
    const basicStats = await SupabaseUtils.getDashboardStats();

    // Enhanced stats based on user role
    let enhancedStats: DashboardStats = {
      ...basicStats,
    };

    if (userProfile.role === "Administrator") {
      // Admin gets comprehensive stats
      const [
        activeStudentsResult,
        activeCoursesResult,
        recentNotificationsResult
      ] = await Promise.all([
        // Active students (students enrolled in at least one course)
        supabase
          .from(TABLES.STUDENTS)
          .select("id", {count: "exact", head: true})
          .not("enrolled_courses", "eq", "{}"),
        
        // Active courses
        supabase
          .from(TABLES.COURSES)
          .select("id", {count: "exact", head: true})
          .eq("is_active", true),
        
        // Recent notifications
        supabase
          .from(TABLES.NOTIFICATIONS)
          .select("id", {count: "exact", head: true})
          .eq("is_active", true)
          .gte("created_at", new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()) // Last 7 days
      ]);

      enhancedStats = {
        ...enhancedStats,
        activeStudents: activeStudentsResult.count || 0,
        activeCourses: activeCoursesResult.count || 0,
        recentNotifications: recentNotificationsResult.count || 0,
      };

    } else if (userProfile.role === "Instructor") {
      // Instructor gets stats for their courses
      const [
        instructorCoursesResult
      ] = await Promise.all([
        // Instructor's courses
        supabase
          .from(TABLES.COURSES)
          .select("id, students", {count: "exact"})
          .eq("instructor_id", uid)
          .eq("is_active", true)
      ]);

      // Calculate total enrolled students across instructor's courses
      const totalEnrolledStudents = instructorCoursesResult.data?.reduce((total, course) => {
        return total + (course.students?.length || 0);
      }, 0) || 0;

      enhancedStats = {
        totalStudents: totalEnrolledStudents,
        totalInstructors: 1, // Just the current instructor
        totalCourses: instructorCoursesResult.count || 0,
        totalAdmins: 0, // Not relevant for instructors
        activeCourses: instructorCoursesResult.count || 0,
      };

    } else if (userProfile.role === "Student") {
      // Student gets personal stats
      const [
        studentCoursesResult
      ] = await Promise.all([
        // Student's enrolled courses
        supabase
          .from(TABLES.COURSES)
          .select("id", {count: "exact", head: true})
          .contains("students", [uid])
          .eq("is_active", true)
      ]);

      enhancedStats = {
        totalStudents: 1, // Just the current student
        totalInstructors: 0, // Not relevant for students
        totalCourses: studentCoursesResult.count || 0,
        totalAdmins: 0, // Not relevant for students
        activeCourses: studentCoursesResult.count || 0,
      };
    }

    logger.info(`Dashboard stats retrieved for user ${uid} (role: ${userProfile.role})`, enhancedStats);
    return {stats: enhancedStats, userRole: userProfile.role};
  } catch (error) {
    handleError(error, "getDashboardStats", "Failed to get dashboard statistics");
  }
});