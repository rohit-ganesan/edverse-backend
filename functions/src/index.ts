import {onRequest, onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";

// =============================================================================
// Import Functions from Domain-Specific Files
// =============================================================================

// Auth Functions
export {onUserCreate} from "./auth/onUserCreate";
export {updateUserProfile} from "./auth/updateUserProfile";

// Course Functions
export {createCourse} from "./courses/createCourse";
export {getUserCourses} from "./courses/getUserCourses";

// Student Functions
export {getStudents} from "./students/getStudents";
export {enrollStudentInCourse} from "./students/enrollStudentInCourse";

// Instructor Functions
export {getInstructors} from "./instructors/getInstructors";

// Dashboard Functions
export {getDashboardStats} from "./dashboard/getDashboardStats";

// Notification Functions
export {createNotification} from "./notifications/createNotification";
export {getUserNotifications} from "./notifications/getUserNotifications";

// Migration Functions
export {runTeacherToInstructorMigration} from "./migration/runTeacherToInstructorMigration";

// =============================================================================
// Utility Functions (Keep in index.ts for now)
// =============================================================================

/**
 * Health check endpoint
 * Simple HTTP endpoint to verify the functions are running
 */
export const healthCheck = onRequest((request, response) => {
  logger.info("Health check requested");
  response.json({
    status: "healthy",
    timestamp: new Date().toISOString(),
    version: "1.0.0",
  });
});

/**
 * Test function for development
 * Simple callable function to test the connection
 */
export const testFunction = onCall(async (request) => {
  logger.info("Test function called", {data: request.data});
  return {
    message: "EdVerse backend is working!",
    timestamp: new Date().toISOString(),
    data: request.data,
  };
});
