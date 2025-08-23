import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {supabase, SupabaseUtils} from "../lib/supabase";
import {TABLES} from "../lib/collections";
// UserProfile import removed - using SupabaseUtils.getUserProfile instead
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Migration function to convert legacy data structures to Supabase format
 * Only administrators can run migrations
 * This replaces the old Firebase-to-Firestore migration with Firebase-to-Supabase migration
 *
 * @param request.data.migrationData - Optional migration configuration
 * @returns Promise<{success: boolean, message: string, results: any}>
 */
export const runDataMigration = onCall(async (request) => {
  const uid = requireAuth(request);
  const {migrationData = {}} = request.data || {};

  try {
    // Verify authorization - only administrators can run migrations
    const userProfile = await SupabaseUtils.getUserProfile(uid);
    requireRole(userProfile.role, ["Administrator"], "runDataMigration");

    logger.info("Starting data migration to Supabase format", {
      requestedBy: uid,
      migrationData
    });

    const results = {
      usersProcessed: 0,
      coursesProcessed: 0,
      studentsProcessed: 0,
      instructorsProcessed: 0,
      errors: [] as string[]
    };

    // Example migration: Update any legacy field names or data structures
    try {
      // Migrate user profiles to ensure proper field mapping
      const {data: users, error: usersError} = await supabase
        .from(TABLES.USERS)
        .select("*");

      if (usersError) {
        throw usersError;
      }

      for (const user of users || []) {
        let needsUpdate = false;
        const updates: any = {};

        // Check for legacy field names and convert them
        if ((user as any).firstName && !user.first_name) {
          updates.first_name = (user as any).firstName;
          needsUpdate = true;
        }

        if ((user as any).lastName && !user.last_name) {
          updates.last_name = (user as any).lastName;
          needsUpdate = true;
        }

        if (needsUpdate) {
          const {error: updateError} = await supabase
            .from(TABLES.USERS)
            .update({
              ...updates,
              updated_at: new Date().toISOString()
            })
            .eq("id", user.id);

          if (updateError) {
            results.errors.push(`Failed to update user ${user.id}: ${updateError.message}`);
          } else {
            results.usersProcessed++;
          }
        }
      }

      // Migrate courses - convert instructorId to instructor_id if needed
      const {data: courses, error: coursesError} = await supabase
        .from(TABLES.COURSES)
        .select("*");

      if (coursesError) {
        throw coursesError;
      }

      for (const course of courses || []) {
        let needsUpdate = false;
        const updates: any = {};

        // Check for legacy field names
        if ((course as any).instructorId && !course.instructor_id) {
          updates.instructor_id = (course as any).instructorId;
          needsUpdate = true;
        }

        if ((course as any).name && !course.title) {
          updates.title = (course as any).name;
          needsUpdate = true;
        }

        if (needsUpdate) {
          const {error: updateError} = await supabase
            .from(TABLES.COURSES)
            .update({
              ...updates,
              updated_at: new Date().toISOString()
            })
            .eq("id", course.id);

          if (updateError) {
            results.errors.push(`Failed to update course ${course.id}: ${updateError.message}`);
          } else {
            results.coursesProcessed++;
          }
        }
      }

      // Additional migrations can be added here as needed
      logger.info("Data migration completed", results);

      return {
        success: true,
        message: "Data migration completed successfully",
        results
      };

    } catch (migrationError) {
      logger.error("Migration failed:", migrationError);
      throw migrationError;
    }

  } catch (error) {
    handleError(error, "runDataMigration", "Data migration failed");
  }
});

/**
 * Legacy function name for backward compatibility
 * @deprecated Use runDataMigration instead
 */
export const runTeacherToInstructorMigration = runDataMigration;