import {onCall} from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import {supabase, SupabaseUtils} from "../lib/supabase";
import {TABLES} from "../lib/collections";
import {UserProfile} from "../lib/types";
import {requireAuth, requireRole, handleError} from "../lib/errors";

/**
 * Updates a user's profile information in Supabase
 * Users can update their own profile, or administrators can update any profile
 *
 * @param request.data.userId - ID of user to update (optional, defaults to current user)
 * @param request.data.profileData - Profile data to update
 * @returns Promise<{success: boolean, data: UserProfile}>
 */
export const updateUserProfile = onCall(async (request) => {
  const {userId, profileData} = request.data;
  const uid = requireAuth(request);
  const targetUserId = userId || uid; // Default to current user if no userId provided

  try {
    // Users can update their own profile, or check admin privileges for others
    if (uid !== targetUserId) {
      const userProfile = await SupabaseUtils.getUserProfile(uid);
      requireRole(userProfile.role, ["Administrator"], "updateUserProfile");
    }

    // Prepare update data with proper field mapping
    const updateData: Partial<UserProfile> = {
      updated_at: new Date().toISOString(),
    };

    // Map fields from camelCase to snake_case if needed
    if (profileData.firstName) updateData.first_name = profileData.firstName;
    if (profileData.lastName) updateData.last_name = profileData.lastName;
    if (profileData.first_name) updateData.first_name = profileData.first_name;
    if (profileData.last_name) updateData.last_name = profileData.last_name;
    if (profileData.email) updateData.email = profileData.email;
    if (profileData.address) updateData.address = profileData.address;
    if (profileData.role) updateData.role = profileData.role;
    if (profileData.avatar_url) updateData.avatar_url = profileData.avatar_url;

    // Update the user profile
    const updatedProfile = await SupabaseUtils.updateUserProfile(targetUserId, updateData);

    // If role is being updated, also update role-specific table
    if (profileData.role && profileData.role !== (await SupabaseUtils.getUserProfile(targetUserId)).role) {
      const roleUpdateData = {
        first_name: updateData.first_name,
        last_name: updateData.last_name,
        email: updateData.email,
        updated_at: new Date().toISOString(),
      };

      if (profileData.role === "Instructor") {
        // Update or create instructor record
        const {error: instructorError} = await supabase
          .from(TABLES.INSTRUCTORS)
          .upsert({
            id: targetUserId,
            subjects: [],
            courses: [],
            ...roleUpdateData,
          });

        if (instructorError) {
          logger.error("Error updating instructor profile:", instructorError);
        }
      } else if (profileData.role === "Student") {
        // Update or create student record
        const {error: studentError} = await supabase
          .from(TABLES.STUDENTS)
          .upsert({
            id: targetUserId,
            grade: profileData.grade || "",
            enrolled_courses: [],
            ...roleUpdateData,
          });

        if (studentError) {
          logger.error("Error updating student profile:", studentError);
        }
      }
    }

    logger.info(`User profile updated: ${targetUserId}`);
    return {success: true, data: updatedProfile};
  } catch (error) {
    handleError(error, "updateUserProfile", "Failed to update user profile");
  }
});