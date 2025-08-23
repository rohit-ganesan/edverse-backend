/**
 * Updated TypeScript interfaces for Supabase PostgreSQL compatibility
 * Converted from Firestore timestamp handling to PostgreSQL timestamps
 * Updated ID strategy and field naming conventions
 */

/**
 * Base interface for all database entities
 */
export interface BaseEntity {
  id: string; // UUID in PostgreSQL
  created_at: string; // ISO timestamp string
  updated_at: string; // ISO timestamp string
}

/**
 * User profile interface - matches PostgreSQL users table
 */
export interface UserProfile extends BaseEntity {
  first_name: string;
  last_name: string;
  email: string;
  address?: string;
  role: "Administrator" | "Instructor" | "Student" | "Parent";
  avatar_url?: string;
}

/**
 * Course interface - matches PostgreSQL courses table
 */
export interface Course extends BaseEntity {
  name: string; // Changed from title to match database schema
  description: string;
  instructor_id: string; // Foreign key to users table
  instructor_name: string; // Denormalized for performance
  subject: string;
  grade?: string;
  students: string[]; // Changed from enrolled_students to match database schema
  max_students?: number;
  start_date?: string;
  end_date?: string;
  is_active: boolean;
}

/**
 * Student interface - matches PostgreSQL students table
 */
export interface Student extends BaseEntity {
  first_name: string;
  last_name: string;
  email: string;
  grade: string;
  parent_email?: string;
  parent_phone?: string;
  enrolled_courses: string[]; // Array of course IDs
  student_id?: string; // School-specific student ID
  date_of_birth?: string;
  address?: string;
}

/**
 * Instructor interface - matches PostgreSQL instructors table
 */
export interface Instructor extends BaseEntity {
  first_name: string;
  last_name: string;
  email: string;
  subjects: string[]; // Array of subjects they can teach
  courses: string[]; // Array of course IDs they're assigned to
  phone?: string;
  department?: string;
  hire_date?: string;
  qualification?: string;
}

/**
 * Notification interface - matches PostgreSQL notifications table
 */
export interface Notification extends BaseEntity {
  title: string;
  message: string;
  type: "info" | "success" | "warning" | "error";
  target_role: "Administrator" | "Instructor" | "Student" | "Parent" | "all";
  target_users?: string[]; // Specific user IDs (optional)
  created_by: string; // User ID who created the notification
  is_active: boolean;
  expires_at?: string; // Optional expiration date
  priority: "low" | "medium" | "high";
}

/**
 * Dashboard statistics interface
 */
export interface DashboardStats {
  totalStudents: number;
  totalInstructors: number;
  totalCourses: number;
  totalAdmins: number;
  activeStudents?: number;
  activeCourses?: number;
  recentNotifications?: number;
}

/**
 * Grade interface - matches PostgreSQL grades table
 */
export interface Grade extends BaseEntity {
  student_id: string;
  course_id: string;
  instructor_id: string;
  assignment_id?: string; // Optional, for assignment-specific grades
  score: number;
  max_score: number;
  percentage: number; // Calculated field
  letter_grade?: string; // A, B, C, D, F
  graded_at: string;
  comments?: string;
}

/**
 * Attendance interface - matches PostgreSQL attendance table
 */
export interface Attendance extends BaseEntity {
  student_id: string;
  course_id: string;
  instructor_id: string;
  date: string; // Date only (YYYY-MM-DD)
  status: "present" | "absent" | "late" | "excused";
  notes?: string;
  marked_by: string; // User ID who marked attendance
}

/**
 * Assignment interface - matches PostgreSQL assignments table
 */
export interface Assignment extends BaseEntity {
  title: string;
  description: string;
  course_id: string;
  instructor_id: string;
  due_date: string;
  max_score: number;
  assignment_type: "homework" | "quiz" | "exam" | "project" | "presentation";
  instructions?: string;
  attachments?: string[]; // URLs to attached files
  is_published: boolean;
}

/**
 * Submission interface - matches PostgreSQL submissions table
 */
export interface Submission extends BaseEntity {
  assignment_id: string;
  student_id: string;
  course_id: string;
  instructor_id: string; // Denormalized for easier queries
  content?: string; // Text submission
  attachments?: string[]; // URLs to submitted files
  submitted_at: string;
  grade?: number;
  feedback?: string;
  status: "draft" | "submitted" | "graded" | "returned";
  late_submission: boolean;
}

/**
 * Message interface - matches PostgreSQL messages table
 */
export interface Message extends BaseEntity {
  sender_id: string;
  recipient_id: string;
  subject: string;
  content: string;
  is_read: boolean;
  message_type: "direct" | "announcement" | "system";
  parent_message_id?: string; // For threading
  attachments?: string[];
}

/**
 * Event interface - matches PostgreSQL events table
 */
export interface Event extends BaseEntity {
  title: string;
  description: string;
  event_type: "class" | "exam" | "meeting" | "holiday" | "deadline" | "other";
  start_time: string; // Full datetime
  end_time: string; // Full datetime
  location?: string;
  created_by: string; // User ID
  target_audience: "all" | "instructors" | "students" | "admin";
  course_id?: string; // Optional, for course-specific events
  is_recurring: boolean;
  recurrence_pattern?: string; // Cron-like pattern for recurring events
}

/**
 * Database response types for API operations
 */
export interface DatabaseResponse<T> {
  data?: T;
  error?: string;
  count?: number;
}

/**
 * Pagination interface for list queries
 */
export interface PaginationOptions {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  search?: string;
}

/**
 * Query filter interface
 */
export interface QueryFilters {
  [key: string]: any;
  dateFrom?: string;
  dateTo?: string;
  status?: string;
  role?: string;
}

/**
 * Bulk operation result interface
 */
export interface BulkOperationResult {
  success: boolean;
  processed: number;
  errors: Array<{
    id: string;
    error: string;
  }>;
}

/**
 * File upload interface
 */
export interface FileUpload {
  id: string;
  filename: string;
  url: string;
  size: number;
  mimetype: string;
  uploaded_by: string;
  uploaded_at: string;
}

/**
 * Real-time subscription types
 */
export type RealtimePayload<T> = {
  eventType: "INSERT" | "UPDATE" | "DELETE";
  new?: T;
  old?: T;
  table: string;
};

/**
 * Auth user type from Supabase
 */
export interface AuthUser {
  id: string;
  email?: string;
  role?: string;
  aud: string;
  exp: number;
  iat: number;
}

/**
 * Function return types for consistency
 */
export interface FunctionResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

/**
 * Migration status interface
 */
export interface MigrationStatus {
  completed: boolean;
  step: string;
  progress: number;
  errors: string[];
  startedAt: string;
  completedAt?: string;
}

// Export commonly used union types
export type UserRole = UserProfile["role"];
export type NotificationType = Notification["type"];
export type AttendanceStatus = Attendance["status"];
export type AssignmentType = Assignment["assignment_type"];
export type SubmissionStatus = Submission["status"];
export type EventType = Event["event_type"];
export type MessageType = Message["message_type"];