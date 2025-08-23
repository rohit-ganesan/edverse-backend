import { createClient } from '@supabase/supabase-js';
import * as logger from 'firebase-functions/logger';

/**
 * Supabase client configuration for Firebase Functions
 * Uses service role key for server-side operations with full permissions
 */

// Get environment variables
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceRoleKey) {
  throw new Error('Missing Supabase environment variables. Please set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
}

/**
 * Supabase client with service role key
 * This client has full permissions and bypasses RLS policies
 * Use with caution and implement proper authorization checks
 */
export const supabase = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

/**
 * Database utility functions for common operations
 */
export class SupabaseUtils {
  /**
   * Get user profile by ID
   */
  static async getUserProfile(userId: string) {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', userId)
        .single();

      if (error) {
        logger.error('Error fetching user profile:', error);
        throw error;
      }

      return data;
    } catch (error) {
      logger.error('Failed to get user profile:', error);
      throw error;
    }
  }

  /**
   * Create a new user profile
   */
  static async createUserProfile(userData: any) {
    try {
      const { data, error } = await supabase
        .from('users')
        .insert(userData)
        .select()
        .single();

      if (error) {
        logger.error('Error creating user profile:', error);
        throw error;
      }

      return data;
    } catch (error) {
      logger.error('Failed to create user profile:', error);
      throw error;
    }
  }

  /**
   * Update user profile
   */
  static async updateUserProfile(userId: string, updates: any) {
    try {
      const { data, error } = await supabase
        .from('users')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select()
        .single();

      if (error) {
        logger.error('Error updating user profile:', error);
        throw error;
      }

      return data;
    } catch (error) {
      logger.error('Failed to update user profile:', error);
      throw error;
    }
  }

  /**
   * Get courses by instructor ID
   */
  static async getCoursesByInstructor(instructorId: string) {
    try {
      const { data, error } = await supabase
        .from('courses')
        .select('*')
        .eq('instructor_id', instructorId);

      if (error) {
        logger.error('Error fetching instructor courses:', error);
        throw error;
      }

      return data || [];
    } catch (error) {
      logger.error('Failed to get instructor courses:', error);
      throw error;
    }
  }

  /**
   * Get courses by student ID (enrolled courses)
   */
  static async getCoursesByStudent(studentId: string) {
    try {
      const { data, error } = await supabase
        .from('courses')
        .select('*')
        .contains('students', [studentId]); // Changed from enrolled_students to students

      if (error) {
        logger.error('Error fetching student courses:', error);
        throw error;
      }

      return data || [];
    } catch (error) {
      logger.error('Failed to get student courses:', error);
      throw error;
    }
  }

  /**
   * Get all active notifications for a role
   */
  static async getNotificationsByRole(targetRole: string) {
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('is_active', true)
        .or(`target_role.eq.${targetRole},target_role.eq.all`)
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) {
        logger.error('Error fetching notifications:', error);
        throw error;
      }

      return data || [];
    } catch (error) {
      logger.error('Failed to get notifications:', error);
      throw error;
    }
  }

  /**
   * Get dashboard statistics
   */
  static async getDashboardStats() {
    try {
      const [
        studentsResult,
        instructorsResult,
        coursesResult,
        adminsResult
      ] = await Promise.all([
        supabase.from('students').select('id', { count: 'exact', head: true }),
        supabase.from('instructors').select('id', { count: 'exact', head: true }),
        supabase.from('courses').select('id', { count: 'exact', head: true }),
        supabase.from('users').select('id', { count: 'exact', head: true }).eq('role', 'Administrator')
      ]);

      return {
        totalStudents: studentsResult.count || 0,
        totalInstructors: instructorsResult.count || 0,
        totalCourses: coursesResult.count || 0,
        totalAdmins: adminsResult.count || 0,
      };
    } catch (error) {
      logger.error('Failed to get dashboard stats:', error);
      throw error;
    }
  }

  /**
   * Enroll student in course
   */
  static async enrollStudentInCourse(studentId: string, courseId: string) {
    try {
      // First, get current enrolled students
      const { data: course, error: courseError } = await supabase
        .from('courses')
        .select('students')
        .eq('id', courseId)
        .single();

      if (courseError) {
        logger.error('Error fetching course:', courseError);
        throw courseError;
      }

      const enrolledStudents = course.students || [];
      if (!enrolledStudents.includes(studentId)) {
        enrolledStudents.push(studentId);
      }

      // Update course with new enrolled student
      const { error: updateError } = await supabase
        .from('courses')
        .update({ 
          students: enrolledStudents,
          updated_at: new Date().toISOString() 
        })
        .eq('id', courseId);

      if (updateError) {
        logger.error('Error updating course enrollment:', updateError);
        throw updateError;
      }

      // Also get student's current enrolled courses
      const { data: student, error: studentError } = await supabase
        .from('students')
        .select('enrolled_courses')
        .eq('id', studentId)
        .single();

      if (studentError) {
        logger.error('Error fetching student:', studentError);
        throw studentError;
      }

      const enrolledCourses = student.enrolled_courses || [];
      if (!enrolledCourses.includes(courseId)) {
        enrolledCourses.push(courseId);
      }

      // Update student with new enrolled course
      const { error: studentUpdateError } = await supabase
        .from('students')
        .update({ 
          enrolled_courses: enrolledCourses,
          updated_at: new Date().toISOString() 
        })
        .eq('id', studentId);

      if (studentUpdateError) {
        logger.error('Error updating student enrollment:', studentUpdateError);
        throw studentUpdateError;
      }

      return true;
    } catch (error) {
      logger.error('Failed to enroll student in course:', error);
      throw error;
    }
  }
}

/**
 * Helper function to handle Supabase errors
 */
export function handleSupabaseError(error: any, context: string): never {
  logger.error(`Supabase error in ${context}:`, error);
  throw new Error(`Database operation failed: ${error.message || 'Unknown error'}`);
}

logger.info('Supabase client initialized for Firebase Functions');
