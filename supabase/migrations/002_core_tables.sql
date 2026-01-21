-- ============================================================================
-- EdVerse: Core Tables Schema
-- ============================================================================
-- This migration ensures core tables exist with tenant_id for multi-tenant isolation.
-- Core tables: instructors, students, classes, attendance, fees
-- ============================================================================

-- ============================================================================
-- 1. Ensure tenant_id exists on all core tables
-- ============================================================================

-- Instructors table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' 
      AND table_name = 'instructors' 
      AND column_name = 'tenant_id'
  ) THEN
    ALTER TABLE public.instructors
      ADD COLUMN tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
  END IF;
END$$;

-- Students table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' 
      AND table_name = 'students' 
      AND column_name = 'tenant_id'
  ) THEN
    ALTER TABLE public.students
      ADD COLUMN tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
  END IF;
END$$;

-- Classes table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' 
      AND table_name = 'classes' 
      AND column_name = 'tenant_id'
  ) THEN
    ALTER TABLE public.classes
      ADD COLUMN tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
  END IF;
END$$;

-- Attendance table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' 
      AND table_name = 'attendance' 
      AND column_name = 'tenant_id'
  ) THEN
    ALTER TABLE public.attendance
      ADD COLUMN tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
  END IF;
END$$;

-- Fees table (check if it exists, create if not)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' 
      AND table_name = 'fees'
  ) THEN
    CREATE TABLE public.fees (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
      student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
      fee_type TEXT NOT NULL,
      amount DECIMAL(10, 2) NOT NULL,
      due_date TIMESTAMPTZ,
      paid_date TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'overdue', 'waived')),
      payment_method TEXT,
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  ELSE
    -- Table exists, just add tenant_id if missing
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' 
        AND table_name = 'fees' 
        AND column_name = 'tenant_id'
    ) THEN
      ALTER TABLE public.fees
        ADD COLUMN tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
    END IF;
  END IF;
END$$;

-- ============================================================================
-- 2. Create indexes for performance
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_instructors_tenant_id ON public.instructors(tenant_id);
CREATE INDEX IF NOT EXISTS idx_students_tenant_id ON public.students(tenant_id);
CREATE INDEX IF NOT EXISTS idx_classes_tenant_id ON public.classes(tenant_id);
CREATE INDEX IF NOT EXISTS idx_attendance_tenant_id ON public.attendance(tenant_id);
CREATE INDEX IF NOT EXISTS idx_fees_tenant_id ON public.fees(tenant_id);

-- Additional indexes for common queries
CREATE INDEX IF NOT EXISTS idx_attendance_student_date ON public.attendance(student_id, date);
CREATE INDEX IF NOT EXISTS idx_attendance_class_date ON public.attendance(class_id, date);
CREATE INDEX IF NOT EXISTS idx_fees_student_status ON public.fees(student_id, status);
CREATE INDEX IF NOT EXISTS idx_fees_due_date ON public.fees(due_date) WHERE status = 'pending';

-- ============================================================================
-- 3. Add updated_at triggers if not exist
-- ============================================================================

-- Ensure updated_at trigger function exists
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Add updated_at triggers to core tables
DO $$
BEGIN
  -- Fees table
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'update_fees_updated_at'
  ) THEN
    CREATE TRIGGER update_fees_updated_at
      BEFORE UPDATE ON public.fees
      FOR EACH ROW
      EXECUTE FUNCTION update_updated_at_column();
  END IF;
END$$;

-- ============================================================================
-- 4. Add NOT NULL constraints (after data migration if needed)
-- ============================================================================

-- Note: These should be added after ensuring all existing rows have tenant_id
-- For now, we'll make them nullable to allow gradual migration

-- Future: After data migration, add:
-- ALTER TABLE public.instructors ALTER COLUMN tenant_id SET NOT NULL;
-- ALTER TABLE public.students ALTER COLUMN tenant_id SET NOT NULL;
-- ALTER TABLE public.classes ALTER COLUMN tenant_id SET NOT NULL;
-- ALTER TABLE public.attendance ALTER COLUMN tenant_id SET NOT NULL;
-- ALTER TABLE public.fees ALTER COLUMN tenant_id SET NOT NULL;

COMMENT ON COLUMN public.instructors.tenant_id IS 'Tenant/school this instructor belongs to';
COMMENT ON COLUMN public.students.tenant_id IS 'Tenant/school this student belongs to';
COMMENT ON COLUMN public.classes.tenant_id IS 'Tenant/school this class belongs to';
COMMENT ON COLUMN public.attendance.tenant_id IS 'Tenant/school this attendance record belongs to';
COMMENT ON COLUMN public.fees.tenant_id IS 'Tenant/school this fee record belongs to';
