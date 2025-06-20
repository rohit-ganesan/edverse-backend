import {onDocumentCreated} from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import {db, auth} from "../lib/firebase";
import {COLLECTIONS} from "../lib/collections";
import {UserProfile, Instructor, Student} from "../lib/types";
import {handleError} from "../lib/errors";

/**
 * Trigger when a new user is created in the users collection
 * Creates role-specific documents and sets custom claims
 *
 * @trigger firestore document created in users/{userId}
 */
export const onUserCreate = onDocumentCreated(
  `${COLLECTIONS.USERS}/{userId}`,
  async (event) => {
    const userId = event.params.userId;
    const userData = event.data?.data() as UserProfile;

    logger.info(`New user created: ${userId}`, {userData});

    try {
      // Set custom claims based on role
      await auth.setCustomUserClaims(userId, {role: userData.role});

      // Create role-specific document
      if (userData.role === "Instructor") {
        const instructorData: Instructor = {
          firstName: userData.firstName,
          lastName: userData.lastName,
          email: "", // Will be updated when available
          subjects: [],
          courses: [],
          createdAt: event.data?.createTime || new Date(),
          updatedAt: event.data?.createTime || new Date(),
        };
        await db.collection(COLLECTIONS.INSTRUCTORS).doc(userId).set(instructorData);
      } else if (userData.role === "Student") {
        const studentData: Student = {
          firstName: userData.firstName,
          lastName: userData.lastName,
          email: "", // Will be updated when available
          grade: "",
          enrolledCourses: [],
          createdAt: event.data?.createTime || new Date(),
          updatedAt: event.data?.createTime || new Date(),
        };
        await db.collection(COLLECTIONS.STUDENTS).doc(userId).set(studentData);
      }

      logger.info(`Successfully processed new user: ${userId}`);
    } catch (error) {
      handleError(error, `onUserCreate-${userId}`, `Failed to process new user ${userId}`);
    }
  }
);
