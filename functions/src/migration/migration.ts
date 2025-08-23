/**
 * Firebase Firestore Migration Script - COMMENTED OUT FOR SUPABASE MIGRATION
 * This file contained legacy Firebase-to-Firestore migration scripts
 * Now replaced by Supabase migration utilities in runTeacherToInstructorMigration.ts
 * 
 * Original Firebase code was:
 * import {getFirestore, FieldValue} from "firebase-admin/firestore";
 * const db = getFirestore();
 * 
 * All migration functions have been moved to Supabase-based implementations
 */

import * as logger from "firebase-functions/logger";

/**
 * Placeholder functions to prevent import errors
 * Actual migration functionality moved to Supabase-based functions
 */
export async function migrateTeachersToInstructors(): Promise<void> {
  logger.warn("Legacy Firebase migration function called - use Supabase migration instead");
  throw new Error("This Firebase migration is deprecated. Use the new Supabase migration functions.");
}

export async function rollbackInstructorsToTeachers(): Promise<void> {
  logger.warn("Legacy Firebase rollback function called - use Supabase migration instead");
  throw new Error("This Firebase rollback is deprecated. Use the new Supabase migration functions.");
}