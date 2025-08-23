import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {supabase, SupabaseUtils} from "../lib/supabase";
import {TABLES} from "../lib/collections";
import {UserProfile, Instructor, Student} from "../lib/types";
import {requireAuth, handleError} from "../lib/errors";

/**
 * Creates user profile and role-specific records when a new user signs up
 * This replaces the Firestore trigger with a callable function
 * Called after Supabase auth user creation
 *
 * @param request.data.userData - User profile data
 * @returns Promise<{success: boolean, userId: string}>
 */
export const createUserProfile = onCall(async (request) => {
  const {userData} = request.data;
  const uid = requireAuth(request);

  logger.info(`Creating user profile: ${uid}`, {userData});

  try {
    // Create user profile in PostgreSQL
    const userProfile: Partial<UserProfile> = {
      id: uid,
      first_name: userData.first_name || userData.firstName,
      last_name: userData.last_name || userData.lastName,
      email: userData.email,
      address: userData.address || "",
      role: userData.role || "Student",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const createdUser = await SupabaseUtils.createUserProfile(userProfile);

    // Create role-specific document
    if (userData.role === "Instructor") {
      const instructorData: Partial<Instructor> = {
        id: uid,
        first_name: userData.first_name || userData.firstName,
        last_name: userData.last_name || userData.lastName,
        email: userData.email,
        subjects: [],
        courses: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const {error: instructorError} = await supabase
        .from(TABLES.INSTRUCTORS)
        .insert(instructorData);

      if (instructorError) {
        logger.error("Error creating instructor profile:", instructorError);
        throw instructorError;
      }
    } else if (userData.role === "Student") {
      const studentData: Partial<Student> = {
        id: uid,
        first_name: userData.first_name || userData.firstName,
        last_name: userData.last_name || userData.lastName,
        email: userData.email,
        grade: userData.grade || "",
        enrolled_courses: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const {error: studentError} = await supabase
        .from(TABLES.STUDENTS)
        .insert(studentData);

      if (studentError) {
        logger.error("Error creating student profile:", studentError);
        throw studentError;
      }
    }

    logger.info(`Successfully created user profile: ${uid}`);
    return {success: true, userId: uid, data: createdUser};
  } catch (error) {
    handleError(error, `createUserProfile-${uid}`, `Failed to create user profile ${uid}`);
  }
});

/**
 * Legacy function name for backward compatibility
 * @deprecated Use createUserProfile instead
 */
export const onUserCreate = createUserProfile;