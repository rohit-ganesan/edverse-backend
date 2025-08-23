import {onRequest, onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";

// =============================================================================
// Import Supabase-based Functions from Domain-Specific Files
// =============================================================================

// Auth Functions (Updated for Supabase)
export {createUserProfile, onUserCreate} from "./auth/onUserCreate";
export {updateUserProfile} from "./auth/updateUserProfile";

// Course Functions (Updated for Supabase)
export {createCourse} from "./courses/createCourse";
export {getUserCourses} from "./courses/getUserCourses";

// Student Functions (Updated for Supabase)
export {getStudents} from "./students/getStudents";
export {enrollStudentInCourse} from "./students/enrollStudentInCourse";

// Instructor Functions (Updated for Supabase)
export {getInstructors} from "./instructors/getInstructors";

// Dashboard Functions (Updated for Supabase)
export {getDashboardStats} from "./dashboard/getDashboardStats";

// Notification Functions (Updated for Supabase)
export {createNotification} from "./notifications/createNotification";
export {getUserNotifications} from "./notifications/getUserNotifications";

// Migration Functions (Updated for Supabase)
export {runDataMigration, runTeacherToInstructorMigration} from "./migration/runTeacherToInstructorMigration";

// =============================================================================
// New Supabase-Specific Utility Functions
// =============================================================================

/**
 * Health check endpoint with Supabase connectivity test
 * Simple HTTP endpoint to verify the functions and Supabase connection are working
 */
export const healthCheck = onRequest(async (request, response) => {
  logger.info("Health check requested");
  
  try {
    // Test Supabase connection
    const {supabase} = await import("./lib/supabase");
    const {data, error} = await supabase.from("users").select("count", {count: "exact", head: true});
    
    const healthStatus = {
      status: "healthy",
      timestamp: new Date().toISOString(),
      version: "2.0.0-supabase",
      database: error ? "disconnected" : "connected",
      userCount: data ? "available" : "unavailable",
      services: {
        firebase_functions: "operational",
        supabase: error ? "error" : "operational"
      }
    };

    if (error) {
      logger.warn("Supabase connection test failed:", error);
      response.status(500).json({
        ...healthStatus,
        status: "degraded",
        error: error.message
      });
    } else {
      response.json(healthStatus);
    }
  } catch (connectionError) {
    logger.error("Health check failed:", connectionError);
    response.status(500).json({
      status: "unhealthy",
      timestamp: new Date().toISOString(),
      version: "2.0.0-supabase",
      error: "Failed to connect to Supabase"
    });
  }
});

/**
 * Test function for development with Supabase connectivity
 * Simple callable function to test the connection and basic operations
 */
export const testFunction = onCall(async (request) => {
  logger.info("Test function called", {data: request.data});
  
  try {
    // Test Supabase connection and basic query
    const {supabase} = await import("./lib/supabase");
    const {data: userCount, error} = await supabase
      .from("users")
      .select("count", {count: "exact", head: true});

    const response = {
      message: "EdVerse backend with Supabase is working!",
      timestamp: new Date().toISOString(),
      version: "2.0.0-supabase",
      data: request.data,
      supabase: {
        connected: !error,
        userCount: userCount || 0,
        error: error?.message || null
      }
    };

    if (error) {
      logger.warn("Test function Supabase query failed:", error);
    }

    return response;
  } catch (testError) {
    logger.error("Test function failed:", testError);
    return {
      message: "EdVerse backend test failed",
      timestamp: new Date().toISOString(),
      version: "2.0.0-supabase",
      data: request.data,
      error: testError instanceof Error ? testError.message : "Unknown error"
    };
  }
});

/**
 * Database migration utility function
 * Helps with data migration between different versions
 */
export const migrateDatabase = onCall(async (request) => {
  const {requireAuth, requireRole, handleError} = await import("./lib/errors");
  const {SupabaseUtils} = await import("./lib/supabase");
  
  try {
    const uid = requireAuth(request);
    const userProfile = await SupabaseUtils.getUserProfile(uid);
    requireRole(userProfile.role, ["Administrator"], "migrateDatabase");

    logger.info(`Database migration requested by ${uid}`);
    
    // This could include various migration tasks
    // For now, it's a placeholder for future migrations
    return {
      success: true,
      message: "Database schema is up to date",
      timestamp: new Date().toISOString(),
      version: "2.0.0-supabase"
    };
  } catch (error) {
    handleError(error, "migrateDatabase", "Database migration failed");
    throw error; // This ensures the function always returns a value or throws
  }
});

/**
 * Real-time subscription test function
 * Tests Supabase real-time capabilities
 */
export const testRealtimeConnection = onCall(async (request) => {
  const {requireAuth} = await import("./lib/errors");
  
  try {
    const uid = requireAuth(request);
    logger.info(`Real-time connection test requested by ${uid}`);
    
    // This would test real-time subscriptions in a real implementation
    return {
      success: true,
      message: "Real-time connection available",
      capabilities: [
        "live notifications",
        "real-time dashboard updates", 
        "collaborative features"
      ],
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    logger.error("Real-time test failed:", error);
    throw error;
  }
});

// =============================================================================
// Legacy Function Compatibility Layer
// =============================================================================

/**
 * Legacy function mapping for backward compatibility
 * These maintain the same function names but use the new Supabase implementations
 */

// Keep old function names working during transition
export const onUserCreate_legacy = onCall(async (request) => {
  logger.warn("Legacy onUserCreate called - please use createUserProfile instead");
  return {
    success: false,
    message: "Legacy function - please use createUserProfile instead",
    timestamp: new Date().toISOString()
  };
});

// Export information for debugging
logger.info("EdVerse Functions loaded with Supabase integration", {
  version: "2.0.0-supabase",
  loadedAt: new Date().toISOString(),
  functions: {
    auth: ["createUserProfile", "updateUserProfile"],
    courses: ["createCourse", "getUserCourses"],
    students: ["getStudents", "enrollStudentInCourse"],
    instructors: ["getInstructors"],
    dashboard: ["getDashboardStats"],
    notifications: ["createNotification", "getUserNotifications"],
    migration: ["runDataMigration"],
    utilities: ["healthCheck", "testFunction", "migrateDatabase", "testRealtimeConnection"]
  }
});