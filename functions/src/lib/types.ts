/**
 * User profile interface
 */
export interface UserProfile {
  firstName: string;
  lastName: string;
  address: string;
  role: "Administrator" | "Instructor" | "Student" | "Parent";
  createdAt: any;
  updatedAt: any;
}

/**
 * Course interface
 */
export interface Course {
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

/**
 * Student interface
 */
export interface Student {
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

/**
 * Instructor interface
 */
export interface Instructor {
  id?: string;
  firstName: string;
  lastName: string;
  email: string;
  subjects: string[];
  courses: string[];
  createdAt: any;
  updatedAt: any;
}

/**
 * Notification interface
 */
export interface Notification {
  id?: string;
  title: string;
  message: string;
  type: "info" | "success" | "warning" | "error";
  targetRole: string;
  createdBy: string;
  createdAt: any;
  isActive: boolean;
}

/**
 * Dashboard statistics interface
 */
export interface DashboardStats {
  totalStudents: number;
  totalInstructors: number;
  totalCourses: number;
  totalAdmins: number;
}

/**
 * Grade interface
 */
export interface Grade {
  id?: string;
  studentId: string;
  courseId: string;
  instructorId: string;
  assignmentId?: string;
  score: number;
  maxScore: number;
  gradedAt: any;
  createdAt: any;
  updatedAt: any;
}

/**
 * Attendance interface
 */
export interface Attendance {
  id?: string;
  studentId: string;
  courseId: string;
  instructorId: string;
  date: any;
  status: "present" | "absent" | "late" | "excused";
  notes?: string;
  createdAt: any;
  updatedAt: any;
}

/**
 * Assignment interface
 */
export interface Assignment {
  id?: string;
  title: string;
  description: string;
  courseId: string;
  instructorId: string;
  dueDate: any;
  maxScore: number;
  createdAt: any;
  updatedAt: any;
}

/**
 * Submission interface
 */
export interface Submission {
  id?: string;
  assignmentId: string;
  studentId: string;
  instructorId: string;
  content: string;
  submittedAt: any;
  grade?: number;
  feedback?: string;
  createdAt: any;
  updatedAt: any;
}
