-- ============================================================================
-- EdVerse: Minimal RLS Policies
-- ============================================================================
-- This migration creates simple tenant isolation RLS policies.
-- All access control (role/plan checks) is handled in JWT, not RLS.
-- RLS only enforces tenant isolation (users can only access their tenant's data).
-- ============================================================================

-- ============================================================================
-- 1. Helper function to get tenant_id from JWT
-- ============================================================================

CREATE OR REPLACE FUNCTION get_jwt_tenant_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (auth.jwt() -> 'app_metadata' ->> 'tenant_id')::UUID;
$$;

-- ============================================================================
-- 2. Enable RLS on core tables
-- ============================================================================

ALTER TABLE public.instructors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fees ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. Drop existing complex RLS policies (if any)
-- ============================================================================

-- Drop old policies if they exist
DROP POLICY IF EXISTS "tenant_isolation" ON public.instructors;
DROP POLICY IF EXISTS "tenant_isolation" ON public.students;
DROP POLICY IF EXISTS "tenant_isolation" ON public.classes;
DROP POLICY IF EXISTS "tenant_isolation" ON public.attendance;
DROP POLICY IF EXISTS "tenant_isolation" ON public.fees;

-- Drop any role-based policies
DROP POLICY IF EXISTS "instructors_select_by_membership" ON public.instructors;
DROP POLICY IF EXISTS "students_select_by_membership" ON public.students;
DROP POLICY IF EXISTS "classes_select_by_membership" ON public.classes;
DROP POLICY IF EXISTS "attendance_select_scoped" ON public.attendance;
DROP POLICY IF EXISTS "fees_select_scoped" ON public.fees;

-- Drop any write policies with role checks
DROP POLICY IF EXISTS "instructors_write_admin" ON public.instructors;
DROP POLICY IF EXISTS "students_write_admin" ON public.students;
DROP POLICY IF EXISTS "classes_write_admin_teacher" ON public.classes;
DROP POLICY IF EXISTS "attendance_write_admin_teacher" ON public.attendance;
DROP POLICY IF EXISTS "fees_write_admin" ON public.fees;

-- ============================================================================
-- 4. Create simple tenant isolation policies
-- ============================================================================

-- Instructors: Simple tenant isolation
CREATE POLICY "tenant_isolation" ON public.instructors
  FOR ALL
  USING (tenant_id = get_jwt_tenant_id())
  WITH CHECK (tenant_id = get_jwt_tenant_id());

-- Students: Simple tenant isolation
CREATE POLICY "tenant_isolation" ON public.students
  FOR ALL
  USING (tenant_id = get_jwt_tenant_id())
  WITH CHECK (tenant_id = get_jwt_tenant_id());

-- Classes: Simple tenant isolation
CREATE POLICY "tenant_isolation" ON public.classes
  FOR ALL
  USING (tenant_id = get_jwt_tenant_id())
  WITH CHECK (tenant_id = get_jwt_tenant_id());

-- Attendance: Simple tenant isolation
CREATE POLICY "tenant_isolation" ON public.attendance
  FOR ALL
  USING (tenant_id = get_jwt_tenant_id())
  WITH CHECK (tenant_id = get_jwt_tenant_id());

-- Fees: Simple tenant isolation
CREATE POLICY "tenant_isolation" ON public.fees
  FOR ALL
  USING (tenant_id = get_jwt_tenant_id())
  WITH CHECK (tenant_id = get_jwt_tenant_id());

-- ============================================================================
-- 5. Handle NULL tenant_id (for migration period)
-- ============================================================================

-- Allow users to see rows with NULL tenant_id only if they have no tenant
-- This helps during migration when some rows might not have tenant_id yet
-- TODO: Remove these policies after migration is complete

CREATE POLICY "allow_null_tenant_during_migration" ON public.instructors
  FOR SELECT
  USING (tenant_id IS NULL AND get_jwt_tenant_id() IS NULL);

CREATE POLICY "allow_null_tenant_during_migration" ON public.students
  FOR SELECT
  USING (tenant_id IS NULL AND get_jwt_tenant_id() IS NULL);

CREATE POLICY "allow_null_tenant_during_migration" ON public.classes
  FOR SELECT
  USING (tenant_id IS NULL AND get_jwt_tenant_id() IS NULL);

CREATE POLICY "allow_null_tenant_during_migration" ON public.attendance
  FOR SELECT
  USING (tenant_id IS NULL AND get_jwt_tenant_id() IS NULL);

CREATE POLICY "allow_null_tenant_during_migration" ON public.fees
  FOR SELECT
  USING (tenant_id IS NULL AND get_jwt_tenant_id() IS NULL);

-- ============================================================================
-- 6. Comments
-- ============================================================================

COMMENT ON FUNCTION get_jwt_tenant_id() IS 'Extracts tenant_id from JWT app_metadata. Used by RLS policies for tenant isolation.';
COMMENT ON POLICY "tenant_isolation" ON public.instructors IS 'Simple tenant isolation - users can only access their tenant''s data';
COMMENT ON POLICY "tenant_isolation" ON public.students IS 'Simple tenant isolation - users can only access their tenant''s data';
COMMENT ON POLICY "tenant_isolation" ON public.classes IS 'Simple tenant isolation - users can only access their tenant''s data';
COMMENT ON POLICY "tenant_isolation" ON public.attendance IS 'Simple tenant isolation - users can only access their tenant''s data';
COMMENT ON POLICY "tenant_isolation" ON public.fees IS 'Simple tenant isolation - users can only access their tenant''s data';
