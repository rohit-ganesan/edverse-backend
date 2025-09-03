-- Supabase Storage Policies for EdVerse
-- This file contains RLS policies for secure file access

-- Enable RLS on all storage buckets
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- PROFILE AVATARS BUCKET POLICIES
-- ============================================================================

-- Allow users to upload their own avatar
CREATE POLICY "Users can upload their own avatar" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'profile-avatars' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- Allow users to view their own avatar
CREATE POLICY "Users can view their own avatar" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'profile-avatars' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- Allow users to update their own avatar
CREATE POLICY "Users can update their own avatar" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'profile-avatars' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- Allow users to delete their own avatar
CREATE POLICY "Users can delete their own avatar" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'profile-avatars' AND
    auth.uid()::text = (storage.foldername(name))[1]
  );

-- ============================================================================
-- COURSE MATERIALS BUCKET POLICIES
-- ============================================================================

-- Allow instructors to upload course materials
CREATE POLICY "Instructors can upload course materials" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'course-materials' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role IN ('Instructor', 'Administrator')
    )
  );

-- Allow users to view course materials (students, instructors, admins)
CREATE POLICY "Users can view course materials" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'course-materials' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role IN ('Student', 'Instructor', 'Administrator')
    )
  );

-- Allow instructors to update course materials
CREATE POLICY "Instructors can update course materials" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'course-materials' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role IN ('Instructor', 'Administrator')
    )
  );

-- Allow instructors to delete course materials
CREATE POLICY "Instructors can delete course materials" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'course-materials' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role IN ('Instructor', 'Administrator')
    )
  );

-- ============================================================================
-- NOTICE ATTACHMENTS BUCKET POLICIES
-- ============================================================================

-- Allow admins and instructors to upload notice attachments
CREATE POLICY "Admins and instructors can upload notice attachments" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'notice-attachments' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role IN ('Instructor', 'Administrator')
    )
  );

-- Allow all authenticated users to view notice attachments
CREATE POLICY "Users can view notice attachments" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'notice-attachments' AND
    auth.uid() IS NOT NULL
  );

-- Allow admins and instructors to update notice attachments
CREATE POLICY "Admins and instructors can update notice attachments" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'notice-attachments' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role IN ('Instructor', 'Administrator')
    )
  );

-- Allow admins and instructors to delete notice attachments
CREATE POLICY "Admins and instructors can delete notice attachments" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'notice-attachments' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role IN ('Instructor', 'Administrator')
    )
  );

-- ============================================================================
-- STUDENT DOCUMENTS BUCKET POLICIES
-- ============================================================================

-- Allow admins to upload student documents
CREATE POLICY "Admins can upload student documents" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'student-documents' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role = 'Administrator'
    )
  );

-- Allow students to view their own documents, admins to view all
CREATE POLICY "Students can view their own documents, admins can view all" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'student-documents' AND
    (
      EXISTS (
        SELECT 1 FROM user_profiles 
        WHERE id = auth.uid() 
        AND role = 'Administrator'
      ) OR
      auth.uid()::text = (storage.foldername(name))[1]
    )
  );

-- Allow admins to update student documents
CREATE POLICY "Admins can update student documents" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'student-documents' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role = 'Administrator'
    )
  );

-- Allow admins to delete student documents
CREATE POLICY "Admins can delete student documents" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'student-documents' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role = 'Administrator'
    )
  );

-- ============================================================================
-- INSTRUCTOR DOCUMENTS BUCKET POLICIES
-- ============================================================================

-- Allow admins to upload instructor documents
CREATE POLICY "Admins can upload instructor documents" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'instructor-documents' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role = 'Administrator'
    )
  );

-- Allow instructors to view their own documents, admins to view all
CREATE POLICY "Instructors can view their own documents, admins can view all" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'instructor-documents' AND
    (
      EXISTS (
        SELECT 1 FROM user_profiles 
        WHERE id = auth.uid() 
        AND role = 'Administrator'
      ) OR
      auth.uid()::text = (storage.foldername(name))[1]
    )
  );

-- Allow admins to update instructor documents
CREATE POLICY "Admins can update instructor documents" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'instructor-documents' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role = 'Administrator'
    )
  );

-- Allow admins to delete instructor documents
CREATE POLICY "Admins can delete instructor documents" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'instructor-documents' AND
    EXISTS (
      SELECT 1 FROM user_profiles 
      WHERE id = auth.uid() 
      AND role = 'Administrator'
    )
  );

-- ============================================================================
-- BUCKET CREATION (if not exists)
-- ============================================================================

-- Create storage buckets if they don't exist
-- Note: These need to be run manually in Supabase dashboard or via CLI
-- INSERT INTO storage.buckets (id, name, public) VALUES 
--   ('profile-avatars', 'profile-avatars', true),
--   ('course-materials', 'course-materials', true),
--   ('notice-attachments', 'notice-attachments', true),
--   ('student-documents', 'student-documents', false),
--   ('instructor-documents', 'instructor-documents', false)
-- ON CONFLICT (id) DO NOTHING;
