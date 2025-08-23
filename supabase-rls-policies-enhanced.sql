-- Enhanced Row Level Security (RLS) Policies for EdVerse
-- Converted from Firestore security rules to PostgreSQL RLS
-- This file contains comprehensive security policies for all tables

-- Drop existing policies if they exist (ignore errors if they don't exist)
DO $$ 
BEGIN
    -- Drop all existing policies for each table
    DROP POLICY IF EXISTS "Users can read own profile or admin can read any" ON users;
    DROP POLICY IF EXISTS "Users can update own profile or admin can update any" ON users;
    DROP POLICY IF EXISTS "Authenticated users can create profile" ON users;
    DROP POLICY IF EXISTS "Only admins can delete users" ON users;
    DROP POLICY IF EXISTS "Instructors can read instructor data" ON instructors;
    DROP POLICY IF EXISTS "Instructors can update own data" ON instructors;
    DROP POLICY IF EXISTS "Only admins can create instructors" ON instructors;
    DROP POLICY IF EXISTS "Only admins can delete instructors" ON instructors;
    DROP POLICY IF EXISTS "Instructors can read student data" ON students;
    DROP POLICY IF EXISTS "Admins can update students" ON students;
    DROP POLICY IF EXISTS "Only admins can create students" ON students;
    DROP POLICY IF EXISTS "Only admins can delete students" ON students;
    DROP POLICY IF EXISTS "Authenticated users can read courses" ON courses;
    DROP POLICY IF EXISTS "Instructors can update own courses" ON courses;
    DROP POLICY IF EXISTS "Instructors can create courses" ON courses;
    DROP POLICY IF EXISTS "Only admins can delete courses" ON courses;
    DROP POLICY IF EXISTS "Authenticated users can read notifications" ON notifications;
    DROP POLICY IF EXISTS "Only admins can manage notifications" ON notifications;
    DROP POLICY IF EXISTS "Users can read relevant grades" ON grades;
    DROP POLICY IF EXISTS "Instructors can manage grades for their courses" ON grades;
    DROP POLICY IF EXISTS "Users can read relevant attendance" ON attendance;
    DROP POLICY IF EXISTS "Instructors can manage attendance" ON attendance;
    DROP POLICY IF EXISTS "Authenticated users can read assignments" ON assignments;
    DROP POLICY IF EXISTS "Instructors can manage own assignments" ON assignments;
    DROP POLICY IF EXISTS "Users can read relevant submissions" ON submissions;
    DROP POLICY IF EXISTS "Students can manage own submissions" ON submissions;
    DROP POLICY IF EXISTS "Students can update own submissions" ON submissions;
    DROP POLICY IF EXISTS "Instructors can grade submissions" ON submissions;
    DROP POLICY IF EXISTS "Users can read own messages" ON messages;
    DROP POLICY IF EXISTS "Authenticated users can send messages" ON messages;
    DROP POLICY IF EXISTS "Users can update own messages" ON messages;
    DROP POLICY IF EXISTS "Authenticated users can read events" ON events;
    DROP POLICY IF EXISTS "Instructors can manage events" ON events;
EXCEPTION
    WHEN OTHERS THEN
        -- Ignore any errors from dropping non-existent policies
        NULL;
END $$;

-- Enable RLS on all tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE instructors ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;

-- Helper function to get user role from auth.users table via JWT
CREATE OR REPLACE FUNCTION get_user_role(user_id UUID)
RETURNS TEXT AS $$
DECLARE
    user_role TEXT;
BEGIN
    SELECT role INTO user_role 
    FROM users 
    WHERE id = user_id;
    RETURN COALESCE(user_role, 'Student'); -- Default to Student if not found
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper function to check if user is authenticated
CREATE OR REPLACE FUNCTION is_authenticated()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN auth.uid() IS NOT NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper function to check if user is admin
CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN is_authenticated() AND get_user_role(auth.uid()) = 'Administrator';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper function to check if user is instructor
CREATE OR REPLACE FUNCTION is_instructor()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN is_authenticated() AND get_user_role(auth.uid()) = 'Instructor';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper function to check if user is student
CREATE OR REPLACE FUNCTION is_student()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN is_authenticated() AND get_user_role(auth.uid()) = 'Student';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper function to check if user is instructor or admin
CREATE OR REPLACE FUNCTION is_instructor_or_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN is_instructor() OR is_admin();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ===================================
-- USERS TABLE POLICIES
-- ===================================

-- Users can read their own profile or admins can read any profile
CREATE POLICY "Users can read own profile or admin can read any" ON users
    FOR SELECT USING (
        auth.uid() = id OR is_admin()
    );

-- Users can update their own profile or admins can update any profile
CREATE POLICY "Users can update own profile or admin can update any" ON users
    FOR UPDATE USING (
        auth.uid() = id OR is_admin()
    );

-- Anyone authenticated can create a user profile (for registration)
CREATE POLICY "Authenticated users can create profile" ON users
    FOR INSERT WITH CHECK (
        is_authenticated()
    );

-- Only admins can delete user profiles
CREATE POLICY "Only admins can delete users" ON users
    FOR DELETE USING (
        is_admin()
    );

-- ===================================
-- INSTRUCTORS TABLE POLICIES
-- ===================================

-- Instructors/admins can read instructor data, or own data
CREATE POLICY "Instructors can read instructor data" ON instructors
    FOR SELECT USING (
        is_instructor_or_admin() OR auth.uid() = id
    );

-- Admins can update any instructor, instructors can update own data
CREATE POLICY "Instructors can update own data" ON instructors
    FOR UPDATE USING (
        is_admin() OR auth.uid() = id
    );

-- Only admins can create instructor records
CREATE POLICY "Only admins can create instructors" ON instructors
    FOR INSERT WITH CHECK (
        is_admin()
    );

-- Only admins can delete instructor records
CREATE POLICY "Only admins can delete instructors" ON instructors
    FOR DELETE USING (
        is_admin()
    );

-- ===================================
-- STUDENTS TABLE POLICIES
-- ===================================

-- Instructors/admins can read student data, or own data
CREATE POLICY "Instructors can read student data" ON students
    FOR SELECT USING (
        is_instructor_or_admin() OR auth.uid() = id
    );

-- Admins can update any student, instructors can update limited fields
CREATE POLICY "Admins can update students" ON students
    FOR UPDATE USING (
        is_admin() OR auth.uid() = id
    );

-- Only admins can create student records
CREATE POLICY "Only admins can create students" ON students
    FOR INSERT WITH CHECK (
        is_admin()
    );

-- Only admins can delete student records
CREATE POLICY "Only admins can delete students" ON students
    FOR DELETE USING (
        is_admin()
    );

-- ===================================
-- COURSES TABLE POLICIES
-- ===================================

-- All authenticated users can read courses
CREATE POLICY "Authenticated users can read courses" ON courses
    FOR SELECT USING (
        is_authenticated()
    );

-- Admins can update any course, instructors can update their own courses
CREATE POLICY "Instructors can update own courses" ON courses
    FOR UPDATE USING (
        is_admin() OR (is_instructor() AND instructor_id = auth.uid())
    );

-- Instructors and admins can create courses
CREATE POLICY "Instructors can create courses" ON courses
    FOR INSERT WITH CHECK (
        is_instructor_or_admin()
    );

-- Only admins can delete courses
CREATE POLICY "Only admins can delete courses" ON courses
    FOR DELETE USING (
        is_admin()
    );

-- ===================================
-- NOTIFICATIONS TABLE POLICIES
-- ===================================

-- All authenticated users can read notifications
CREATE POLICY "Authenticated users can read notifications" ON notifications
    FOR SELECT USING (
        is_authenticated()
    );

-- Only admins can create/update notifications
CREATE POLICY "Only admins can manage notifications" ON notifications
    FOR ALL USING (
        is_admin()
    );

-- ===================================
-- GRADES TABLE POLICIES
-- ===================================

-- Students can read their own grades, instructors can read grades for their courses, admins can read all
CREATE POLICY "Users can read relevant grades" ON grades
    FOR SELECT USING (
        is_admin() OR 
        (is_instructor() AND instructor_id = auth.uid()) OR
        (is_student() AND student_id = auth.uid())
    );

-- Admins and instructors (for their courses) can write grades
CREATE POLICY "Instructors can manage grades for their courses" ON grades
    FOR ALL USING (
        is_admin() OR (is_instructor() AND instructor_id = auth.uid())
    );

-- ===================================
-- ATTENDANCE TABLE POLICIES
-- ===================================

-- Students can read their own attendance, instructors can read attendance for their courses, admins can read all
CREATE POLICY "Users can read relevant attendance" ON attendance
    FOR SELECT USING (
        is_admin() OR 
        (is_instructor() AND instructor_id = auth.uid()) OR
        (is_student() AND student_id = auth.uid())
    );

-- Instructors and admins can manage attendance
CREATE POLICY "Instructors can manage attendance" ON attendance
    FOR ALL USING (
        is_instructor_or_admin()
    );

-- ===================================
-- ASSIGNMENTS TABLE POLICIES
-- ===================================

-- All authenticated users can read assignments
CREATE POLICY "Authenticated users can read assignments" ON assignments
    FOR SELECT USING (
        is_authenticated()
    );

-- Admins can manage any assignment, instructors can manage their own assignments
CREATE POLICY "Instructors can manage own assignments" ON assignments
    FOR ALL USING (
        is_admin() OR (is_instructor() AND instructor_id = auth.uid())
    );

-- ===================================
-- SUBMISSIONS TABLE POLICIES
-- ===================================

-- Students can read their own submissions, instructors can read submissions for their assignments, admins can read all
CREATE POLICY "Users can read relevant submissions" ON submissions
    FOR SELECT USING (
        is_admin() OR 
        (is_instructor() AND instructor_id = auth.uid()) OR
        (is_student() AND student_id = auth.uid())
    );

-- Students can only create/update their own submissions
CREATE POLICY "Students can manage own submissions" ON submissions
    FOR INSERT WITH CHECK (
        is_student() AND student_id = auth.uid()
    );

CREATE POLICY "Students can update own submissions" ON submissions
    FOR UPDATE USING (
        is_student() AND student_id = auth.uid()
    );

-- Instructors can update submissions for their assignments (for grading)
CREATE POLICY "Instructors can grade submissions" ON submissions
    FOR UPDATE USING (
        is_instructor() AND instructor_id = auth.uid()
    );

-- ===================================
-- MESSAGES TABLE POLICIES
-- ===================================

-- Users can read messages they sent or received, admins can read all
CREATE POLICY "Users can read own messages" ON messages
    FOR SELECT USING (
        is_admin() OR 
        sender_id = auth.uid() OR 
        recipient_id = auth.uid()
    );

-- Authenticated users can send messages
CREATE POLICY "Authenticated users can send messages" ON messages
    FOR INSERT WITH CHECK (
        is_authenticated() AND sender_id = auth.uid()
    );

-- Users can only update their own sent messages
CREATE POLICY "Users can update own messages" ON messages
    FOR UPDATE USING (
        is_authenticated() AND sender_id = auth.uid()
    );

-- ===================================
-- EVENTS TABLE POLICIES
-- ===================================

-- All authenticated users can read events
CREATE POLICY "Authenticated users can read events" ON events
    FOR SELECT USING (
        is_authenticated()
    );

-- Instructors and admins can manage events
CREATE POLICY "Instructors can manage events" ON events
    FOR ALL USING (
        is_instructor_or_admin()
    );

-- ===================================
-- REFRESH SCHEMA CACHE
-- ===================================

-- Refresh the schema cache to ensure all policies are active
NOTIFY pgrst, 'reload schema';

-- Grant necessary permissions for the functions
GRANT EXECUTE ON FUNCTION get_user_role(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION is_authenticated() TO authenticated;
GRANT EXECUTE ON FUNCTION is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION is_instructor() TO authenticated;
GRANT EXECUTE ON FUNCTION is_student() TO authenticated;
GRANT EXECUTE ON FUNCTION is_instructor_or_admin() TO authenticated;
