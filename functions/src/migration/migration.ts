import {getFirestore, FieldValue} from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";

// Get Firestore instance (assuming app is already initialized in index.ts)
const db = getFirestore();

/**
 * Migration script to move data from 'teachers' collection to 'instructors' collection
 * and update all references throughout the database
 */
export async function migrateTeachersToInstructors(): Promise<void> {
  try {
    logger.info("Starting migration from teachers to instructors...");

    // Step 1: Get all documents from teachers collection
    const teachersSnapshot = await db.collection("teachers").get();

    if (teachersSnapshot.empty) {
      logger.info("No teachers to migrate");
      return;
    }

    logger.info(`Found ${teachersSnapshot.size} teachers to migrate`);

    // Step 2: Create instructors collection with same data
    const batch = db.batch();
    const teacherIds: string[] = [];

    teachersSnapshot.forEach((doc) => {
      const teacherData = doc.data();
      const instructorRef = db.collection("instructors").doc(doc.id);

      // Copy data to instructors collection
      batch.set(instructorRef, {
        ...teacherData,
        // Ensure the data structure is correct
        updatedAt: new Date(),
      });

      teacherIds.push(doc.id);
    });

    // Commit the batch to create instructors
    await batch.commit();
    logger.info("Successfully created instructors collection");

    // Step 3: Update all courses to use instructorId instead of teacherId
    const coursesSnapshot = await db.collection("courses").get();

    if (!coursesSnapshot.empty) {
      const courseBatch = db.batch();

      coursesSnapshot.forEach((doc) => {
        const courseData = doc.data();

        if (courseData.teacherId) {
          courseBatch.update(doc.ref, {
            instructorId: courseData.teacherId,
            instructorName: courseData.teacherName || courseData.instructorName,
            teacherId: FieldValue.delete(),
            teacherName: FieldValue.delete(),
            updatedAt: new Date(),
          });
        }
      });

      await courseBatch.commit();
      logger.info("Successfully updated courses collection");
    }

    // Step 4: Update all grades to use instructorId instead of teacherId
    const gradesSnapshot = await db.collection("grades").get();

    if (!gradesSnapshot.empty) {
      const gradesBatch = db.batch();

      gradesSnapshot.forEach((doc) => {
        const gradeData = doc.data();

        if (gradeData.teacherId) {
          gradesBatch.update(doc.ref, {
            instructorId: gradeData.teacherId,
            teacherId: FieldValue.delete(),
            updatedAt: new Date(),
          });
        }
      });

      await gradesBatch.commit();
      logger.info("Successfully updated grades collection");
    }

    // Step 5: Update all attendance records
    const attendanceSnapshot = await db.collection("attendance").get();

    if (!attendanceSnapshot.empty) {
      const attendanceBatch = db.batch();

      attendanceSnapshot.forEach((doc) => {
        const attendanceData = doc.data();

        if (attendanceData.teacherId) {
          attendanceBatch.update(doc.ref, {
            instructorId: attendanceData.teacherId,
            teacherId: FieldValue.delete(),
            updatedAt: new Date(),
          });
        }
      });

      await attendanceBatch.commit();
      logger.info("Successfully updated attendance collection");
    }

    // Step 6: Update all assignments
    const assignmentsSnapshot = await db.collection("assignments").get();

    if (!assignmentsSnapshot.empty) {
      const assignmentsBatch = db.batch();

      assignmentsSnapshot.forEach((doc) => {
        const assignmentData = doc.data();

        if (assignmentData.teacherId) {
          assignmentsBatch.update(doc.ref, {
            instructorId: assignmentData.teacherId,
            teacherId: FieldValue.delete(),
            updatedAt: new Date(),
          });
        }
      });

      await assignmentsBatch.commit();
      logger.info("Successfully updated assignments collection");
    }

    // Step 7: Update all submissions
    const submissionsSnapshot = await db.collection("submissions").get();

    if (!submissionsSnapshot.empty) {
      const submissionsBatch = db.batch();

      submissionsSnapshot.forEach((doc) => {
        const submissionData = doc.data();

        if (submissionData.teacherId) {
          submissionsBatch.update(doc.ref, {
            instructorId: submissionData.teacherId,
            teacherId: FieldValue.delete(),
            updatedAt: new Date(),
          });
        }
      });

      await submissionsBatch.commit();
      logger.info("Successfully updated submissions collection");
    }

    // Step 8: Update user roles from "Teacher" to "Instructor"
    const usersSnapshot = await db.collection("users").where("role", "==", "Teacher").get();

    if (!usersSnapshot.empty) {
      const usersBatch = db.batch();

      usersSnapshot.forEach((doc) => {
        usersBatch.update(doc.ref, {
          role: "Instructor",
          updatedAt: new Date(),
        });
      });

      await usersBatch.commit();
      logger.info("Successfully updated user roles");
    }

    logger.info("Migration completed successfully!");
    logger.info("Please verify the data and then manually delete the teachers collection if everything looks correct.");
  } catch (error) {
    logger.error("Migration failed:", error);
    throw error;
  }
}

/**
 * Rollback function to revert the migration if needed
 */
export async function rollbackInstructorsToTeachers(): Promise<void> {
  try {
    logger.info("Starting rollback from instructors to teachers...");

    // Get all instructors
    const instructorsSnapshot = await db.collection("instructors").get();

    if (instructorsSnapshot.empty) {
      logger.info("No instructors to rollback");
      return;
    }

    // Recreate teachers collection
    const batch = db.batch();

    instructorsSnapshot.forEach((doc) => {
      const instructorData = doc.data();
      const teacherRef = db.collection("teachers").doc(doc.id);
      batch.set(teacherRef, instructorData);
    });

    await batch.commit();
    logger.info("Rollback completed successfully!");
  } catch (error) {
    logger.error("Rollback failed:", error);
    throw error;
  }
}
