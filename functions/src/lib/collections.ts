/**
 * Centralized PostgreSQL table names for Supabase
 * Updated from Firestore collection names to PostgreSQL conventions
 * Use these constants throughout the application to ensure consistency
 */
export const TABLES = {
  USERS: "users",
  INSTRUCTORS: "instructors", 
  STUDENTS: "students",
  COURSES: "courses",
  NOTIFICATIONS: "notifications",
  GRADES: "grades",
  ATTENDANCE: "attendance",
  ASSIGNMENTS: "assignments",
  SUBMISSIONS: "submissions",
  MESSAGES: "messages",
  EVENTS: "events",
} as const;

/**
 * Legacy Firestore collection names (kept for reference)
 * Use TABLES instead for new Supabase operations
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
  // Legacy collection (deprecated after migration)
  TEACHERS: "teachers",
} as const;

/**
 * Type-safe table name type
 */
export type TableName = typeof TABLES[keyof typeof TABLES];

/**
 * Type-safe collection name type (legacy)
 */
export type CollectionName = typeof COLLECTIONS[keyof typeof COLLECTIONS];