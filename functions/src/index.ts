import {onRequest, onCall} from "firebase-functions/v2/https";
import {onDocumentCreated} from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import {initializeApp} from "firebase-admin/app";
import {getFirestore, FieldValue, FieldPath} from "firebase-admin/firestore";
import {getAuth} from "firebase-admin/auth";

// Initialize Firebase Admin
initializeApp();
const db = getFirestore();
const auth = getAuth();

// Types
interface UserProfile {
  firstName: string;
  lastName: string;
  address: string;
  role: "Administrator" | "Instructor" | "Student" | "Parent";
  createdAt: any;
  updatedAt: any;
}

interface Course {
  id?: string;
  name: string;
  description: string;
  instructorId: string;
  instructorName: string;
  subject: string;
  grade: string;
  students: string[];
  createdAt: any;
  updatedAt: any;
}

interface Student {
  id?: string;
  firstName: string;
  lastName: string;
  email: string;
  grade: string;
  parentEmail?: string;
  enrolledCourses: string[];
  createdAt: any;
  updatedAt: any;
}

interface Instructor {
  id?: string;
  firstName: string;
  lastName: string;
  email: string;
  subjects: string[];
  courses: string[];
  createdAt: any;
  updatedAt: any;
}

// =============================================================================
// Authentication & User Management Functions
// =============================================================================

// Trigger when a new user is created
export const onUserCreate = onDocumentCreated(
  "users/{userId}",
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
        await db.collection("instructors").doc(userId).set(instructorData);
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
        await db.collection("students").doc(userId).set(studentData);
      }

      logger.info(`Successfully processed new user: ${userId}`);
    } catch (error) {
      logger.error(`Error processing new user ${userId}:`, error);
    }
  });

// Update user profile
export const updateUserProfile = onCall(async (request) => {
  const {userId, profileData} = request.data;
  const uid = request.auth?.uid;

  // Verify user is authenticated and authorized
  if (!uid) {
    throw new Error("Authentication required");
  }

  if (uid !== userId) {
    // Check if user has admin privileges
    const userDoc = await db.collection("users").doc(uid).get();
    const userData = userDoc.data() as UserProfile;

    if (userData.role !== "Administrator") {
      throw new Error("Unauthorized to update other users");
    }
  }

  try {
    const updateData = {
      ...profileData,
      updatedAt: new Date(),
    };

    await db.collection("users").doc(userId).update(updateData);

    logger.info(`User profile updated: ${userId}`);
    return {success: true};
  } catch (error) {
    logger.error(`Error updating user profile ${userId}:`, error);
    throw new Error("Failed to update user profile");
  }
});

// =============================================================================
// Course Management Functions
// =============================================================================

// Create a new course
export const createCourse = onCall(async (request) => {
  const {courseData} = request.data;
  const uid = request.auth?.uid;

  if (!uid) {
    throw new Error("Authentication required");
  }

  // Verify user is authorized to create courses
  const userDoc = await db.collection("users").doc(uid).get();
  const userData = userDoc.data() as UserProfile;

  if (!["Administrator", "Instructor"].includes(userData.role)) {
    throw new Error("Unauthorized to create courses");
  }

  try {
    const course: Course = {
      ...courseData,
      students: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const courseRef = await db.collection("courses").add(course);

    // Update instructor's courses list
    await db.collection("instructors").doc(courseData.instructorId).update({
      courses: FieldValue.arrayUnion(courseRef.id),
      updatedAt: new Date(),
    });

    logger.info(`Course created: ${courseRef.id}`);
    return {success: true, courseId: courseRef.id};
  } catch (error) {
    logger.error("Error creating course:", error);
    throw new Error("Failed to create course");
  }
});

// Get courses for a user
export const getUserCourses = onCall(async (request) => {
  const uid = request.auth?.uid;

  if (!uid) {
    throw new Error("Authentication required");
  }

  try {
    const userDoc = await db.collection("users").doc(uid).get();
    const userData = userDoc.data() as UserProfile;

    let courses: any[] = [];

    if (userData.role === "Administrator") {
      // Admins can see all courses
      const coursesSnapshot = await db.collection("courses").get();
      courses = coursesSnapshot.docs.map((doc) => ({id: doc.id, ...doc.data()}));
    } else if (userData.role === "Instructor") {
      // Instructors see their courses
      const coursesSnapshot = await db.collection("courses").where("instructorId", "==", uid).get();
      courses = coursesSnapshot.docs.map((doc) => ({id: doc.id, ...doc.data()}));
    } else if (userData.role === "Student") {
      // Students see enrolled courses
      const studentDoc = await db.collection("students").doc(uid).get();
      const studentData = studentDoc.data() as Student;

      if (studentData.enrolledCourses.length > 0) {
        const coursesSnapshot = await db.collection("courses")
          .where(FieldPath.documentId(), "in", studentData.enrolledCourses)
          .get();
        courses = coursesSnapshot.docs.map((doc) => ({id: doc.id, ...doc.data()}));
      }
    }

    return {courses};
  } catch (error) {
    logger.error("Error getting user courses:", error);
    throw new Error("Failed to get courses");
  }
});

// =============================================================================
// Student Management Functions
// =============================================================================

// Get all students (Admin/Instructor only)
export const getStudents = onCall(async (request) => {
  const uid = request.auth?.uid;

  if (!uid) {
    throw new Error("Authentication required");
  }

  // Verify authorization
  const userDoc = await db.collection("users").doc(uid).get();
  const userData = userDoc.data() as UserProfile;

  if (!["Administrator", "Instructor"].includes(userData.role)) {
    throw new Error("Unauthorized to view students");
  }

  try {
    const studentsSnapshot = await db.collection("students").get();
    const students = studentsSnapshot.docs.map((doc) => ({id: doc.id, ...doc.data()}));

    return {students};
  } catch (error) {
    logger.error("Error getting students:", error);
    throw new Error("Failed to get students");
  }
});

// Enroll student in course
export const enrollStudentInCourse = onCall(async (request) => {
  const {studentId, courseId} = request.data;
  const uid = request.auth?.uid;

  if (!uid) {
    throw new Error("Authentication required");
  }

  // Verify authorization
  const userDoc = await db.collection("users").doc(uid).get();
  const userData = userDoc.data() as UserProfile;

  if (!["Administrator", "Instructor"].includes(userData.role)) {
    throw new Error("Unauthorized to enroll students");
  }

  try {
    // Update student's enrolled courses
    await db.collection("students").doc(studentId).update({
      enrolledCourses: FieldValue.arrayUnion(courseId),
      updatedAt: new Date(),
    });

    // Update course's students list
    await db.collection("courses").doc(courseId).update({
      students: FieldValue.arrayUnion(studentId),
      updatedAt: new Date(),
    });

    logger.info(`Student ${studentId} enrolled in course ${courseId}`);
    return {success: true};
  } catch (error) {
    logger.error("Error enrolling student:", error);
    throw new Error("Failed to enroll student");
  }
});

// =============================================================================
// Instructor Management Functions
// =============================================================================

// Get all instructors (Admin only)
export const getInstructors = onCall(async (request) => {
  const uid = request.auth?.uid;

  if (!uid) {
    throw new Error("Authentication required");
  }

  // Verify authorization
  const userDoc = await db.collection("users").doc(uid).get();
  const userData = userDoc.data() as UserProfile;

  if (userData.role !== "Administrator") {
    throw new Error("Unauthorized to view instructors");
  }

  try {
    const instructorsSnapshot = await db.collection("instructors").get();
    const instructors = instructorsSnapshot.docs.map((doc) => ({id: doc.id, ...doc.data()}));

    return {instructors};
  } catch (error) {
    logger.error("Error getting instructors:", error);
    throw new Error("Failed to get instructors");
  }
});

// =============================================================================
// Dashboard & Analytics Functions
// =============================================================================

// Get dashboard statistics
export const getDashboardStats = onCall(async (request) => {
  const uid = request.auth?.uid;

  if (!uid) {
    throw new Error("Authentication required");
  }

  try {
    const [studentsSnapshot, instructorsSnapshot, coursesSnapshot, adminsSnapshot] = await Promise.all([
      db.collection("students").get(),
      db.collection("instructors").get(),
      db.collection("courses").get(),
      db.collection("users").where("role", "==", "Administrator").get(),
    ]);

    const stats = {
      totalStudents: studentsSnapshot.size,
      totalInstructors: instructorsSnapshot.size,
      totalCourses: coursesSnapshot.size,
      totalAdmins: adminsSnapshot.size,
    };

    return {stats};
  } catch (error) {
    logger.error("Error getting dashboard stats:", error);
    throw new Error("Failed to get dashboard statistics");
  }
});

// =============================================================================
// Notification Functions
// =============================================================================

// Create notification
export const createNotification = onCall(async (request) => {
  const {title, message, type, targetRole} = request.data;
  const uid = request.auth?.uid;

  if (!uid) {
    throw new Error("Authentication required");
  }

  // Verify authorization
  const userDoc = await db.collection("users").doc(uid).get();
  const userData = userDoc.data() as UserProfile;

  if (userData.role !== "Administrator") {
    throw new Error("Unauthorized to create notifications");
  }

  try {
    const notification = {
      title,
      message,
      type: type || "info",
      targetRole: targetRole || "all",
      createdBy: uid,
      createdAt: new Date(),
      isActive: true,
    };

    const notificationRef = await db.collection("notifications").add(notification);

    logger.info(`Notification created: ${notificationRef.id}`);
    return {success: true, notificationId: notificationRef.id};
  } catch (error) {
    logger.error("Error creating notification:", error);
    throw new Error("Failed to create notification");
  }
});

// Get notifications for user
export const getUserNotifications = onCall(async (request) => {
  const uid = request.auth?.uid;

  if (!uid) {
    throw new Error("Authentication required");
  }

  try {
    const userDoc = await db.collection("users").doc(uid).get();
    let userRole = "all"; // Default role if no profile exists

    if (userDoc.exists) {
      const userData = userDoc.data() as UserProfile;
      userRole = userData.role;
    } else {
      // Create a default user profile if it doesn't exist
      const defaultProfile: UserProfile = {
        firstName: "New",
        lastName: "User",
        address: "",
        role: "Student", // Default role
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection("users").doc(uid).set(defaultProfile);
      userRole = defaultProfile.role;
      logger.info(`Created default profile for user: ${uid}`);
    }

    // Simplified query while indexes are building - just get recent notifications
    try {
      // Try the complex query first (with indexes)
      const notificationsSnapshot = await db.collection("notifications")
        .where("isActive", "==", true)
        .where("targetRole", "in", [userRole, "all"])
        .orderBy("createdAt", "desc")
        .limit(10)
        .get();

      const notifications = notificationsSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      return {notifications};
    } catch (indexError) {
      logger.warn("Index not ready, using fallback query", indexError);

      // Fallback: simple query without complex filtering
      const notificationsSnapshot = await db.collection("notifications")
        .where("isActive", "==", true)
        .orderBy("createdAt", "desc")
        .limit(10)
        .get();

      // Filter in memory for now
      const allNotifications = notificationsSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      const filteredNotifications = allNotifications.filter((notification: any) =>
        notification.targetRole === "all" || notification.targetRole === userRole
      );

      return {notifications: filteredNotifications};
    }
  } catch (error) {
    logger.error("Error getting notifications:", error);
    throw new Error("Failed to get notifications");
  }
});

// =============================================================================
// Health Check Function
// =============================================================================

export const healthCheck = onRequest((request, response) => {
  logger.info("Health check requested");
  response.json({
    status: "healthy",
    timestamp: new Date().toISOString(),
    version: "1.0.0",
  });
});

// =============================================================================
// Test Function (Development)
// =============================================================================

export const testFunction = onCall(async (request) => {
  logger.info("Test function called", {data: request.data});
  return {
    message: "EdVerse backend is working!",
    timestamp: new Date().toISOString(),
    data: request.data,
  };
});

// =============================================================================
// Migration Functions
// =============================================================================

// Data migration function (Admin only)
export const runTeacherToInstructorMigration = onCall(async (request) => {
  const uid = request.auth?.uid;

  if (!uid) {
    throw new Error("Authentication required");
  }

  // Verify authorization - only administrators can run migrations
  const userDoc = await db.collection("users").doc(uid).get();
  const userData = userDoc.data() as UserProfile;

  if (userData.role !== "Administrator") {
    throw new Error("Unauthorized - only administrators can run migrations");
  }

  try {
    // Import the migration function
    const {migrateTeachersToInstructors} = await import("./migration.js");

    await migrateTeachersToInstructors();

    logger.info("Migration completed successfully");
    return {success: true, message: "Migration from teachers to instructors completed successfully"};
  } catch (error) {
    logger.error("Migration failed:", error);
    throw new Error("Migration failed: " + (error as Error).message);
  }
});
