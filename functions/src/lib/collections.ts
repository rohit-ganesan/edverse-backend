/**
 * Centralized Firestore collection names
 * Use these constants throughout the application to ensure consistency
 */
export const COLLECTIONS = {
  USERS: "users",
  INSTRUCTORS: "instructors",
  STUDENTS: "students",
  COURSES: "courses",
  NOTIFICATIONS: "notifications",
  GRADES: "grades",
  ATTENDANCE: "attendance",
  ASSIGNMENTS: "assignments",
  SUBMISSIONS: "submissions",
  // Legacy collection (will be removed after migration)
  TEACHERS: "teachers",
} as const;

/**
 * Type-safe collection name type
 */
export type CollectionName = typeof COLLECTIONS[keyof typeof COLLECTIONS];
