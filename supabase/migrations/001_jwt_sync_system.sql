-- ============================================================================
-- EdVerse: JWT Sync System
-- ============================================================================
-- This migration creates the JWT sync system that automatically updates
-- Supabase Auth metadata when tenant/role/plan changes occur.
--
-- The system:
-- 1. Computes user access data (role, plan, features, tenant_id) from database
-- 2. Updates Supabase Auth app_metadata via Admin API
-- 3. Triggers automatically fire on tenant_members and tenants changes
-- ============================================================================

-- Enable required extensions
-- pg_net is available in Supabase for HTTP requests from triggers
CREATE EXTENSION IF NOT EXISTS "pg_net";

-- ============================================================================
-- 1. Function to compute user access data
-- ============================================================================

CREATE OR REPLACE FUNCTION compute_user_access(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant_member RECORD;
  v_plan TEXT;
  v_features TEXT[];
  v_access_data JSONB;
BEGIN
  -- Get user's active tenant membership
  SELECT 
    tm.role,
    tm.tenant_id,
    t.plan,
    t.name as tenant_name,
    t.trial_ends_at
  INTO v_tenant_member
  FROM tenant_members tm
  JOIN tenants t ON t.id = tm.tenant_id
  WHERE tm.user_id = p_user_id
    AND tm.status = 'active'
    AND t.status = 'active'
  LIMIT 1;

  -- If no active membership, return default access
  IF v_tenant_member IS NULL THEN
    RETURN jsonb_build_object(
      'role', 'teacher',
      'plan', 'free',
      'features', ARRAY[]::TEXT[],
      'tenant_id', NULL,
      'tenant_name', NULL
    );
  END IF;

  -- Validate plan
  v_plan := CASE 
    WHEN v_tenant_member.plan IN ('free', 'starter', 'growth') THEN v_tenant_member.plan
    ELSE 'free'
  END;

  -- Compute features based on plan
  -- Free: view-only
  -- Starter: full CRUD
  -- Growth: Starter + online payments, SMS
  v_features := CASE v_plan
    WHEN 'free' THEN ARRAY[
      'teachers.view', 'students.view', 'classes.view', 
      'attendance.view', 'fees.view'
    ]
    WHEN 'starter' THEN ARRAY[
      'teachers.view', 'teachers.create', 'teachers.update', 'teachers.delete',
      'students.view', 'students.create', 'students.update', 'students.delete',
      'classes.view', 'classes.create', 'classes.update', 'classes.delete', 'classes.reschedule',
      'attendance.view', 'attendance.record', 'attendance.import',
      'fees.view', 'fees.record_manual', 'fees.export'
    ]
    WHEN 'growth' THEN ARRAY[
      'teachers.view', 'teachers.create', 'teachers.update', 'teachers.delete',
      'students.view', 'students.create', 'students.update', 'students.delete',
      'classes.view', 'classes.create', 'classes.update', 'classes.delete', 'classes.reschedule',
      'attendance.view', 'attendance.record', 'attendance.import',
      'fees.view', 'fees.record_manual', 'fees.export',
      'fees.online_payment', 'fees.sms_reminders'
    ]
    ELSE ARRAY[]::TEXT[]
  END;

  -- Build access data object
  v_access_data := jsonb_build_object(
    'role', v_tenant_member.role,
    'plan', v_plan,
    'features', v_features,
    'tenant_id', v_tenant_member.tenant_id::TEXT,
    'tenant_name', v_tenant_member.tenant_name,
    'trial_ends_at', v_tenant_member.trial_ends_at
  );

  -- Log computed access data
  RAISE NOTICE '[JWT_SYNC] Computed access for user %: role=%, plan=%, tenant_id=%, features_count=%', 
    p_user_id, v_tenant_member.role, v_plan, v_tenant_member.tenant_id, array_length(v_features, 1);

  RETURN v_access_data;
END;
$$;

-- ============================================================================
-- 2. Function to sync JWT metadata via Supabase Auth Admin API
-- ============================================================================

CREATE OR REPLACE FUNCTION sync_jwt_metadata(p_user_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_access_data JSONB;
  v_supabase_url TEXT;
  v_service_key TEXT;
  v_response_id BIGINT;
BEGIN
  -- Compute access data
  v_access_data := compute_user_access(p_user_id);

  -- Log sync attempt
  RAISE NOTICE '[JWT_SYNC] Starting JWT metadata sync for user %', p_user_id;

  -- Get Supabase configuration from environment variables
  -- These should be set in Supabase dashboard: Settings > Database > Custom Config
  -- Or use: ALTER DATABASE postgres SET app.supabase_url = '...';
  v_supabase_url := current_setting('app.supabase_url', true);
  v_service_key := current_setting('app.service_key', true);

  -- If config not available, log and return (non-blocking)
  -- The sync can be triggered manually later or via Edge Function
  IF v_supabase_url IS NULL OR v_service_key IS NULL THEN
    RAISE WARNING 'Supabase URL or Service Key not configured. JWT sync skipped for user %. Set app.supabase_url and app.service_key database settings.', p_user_id;
    RETURN;
  END IF;

  -- Call Edge Function to sync JWT using pg_net
  -- The Edge Function will handle the Supabase Auth Admin API call
  BEGIN
    PERFORM net.http_post(
      url := v_supabase_url || '/functions/v1/sync-jwt-metadata',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_service_key
      ),
      body := jsonb_build_object(
        'user_id', p_user_id::TEXT,
        'access_data', v_access_data
      )
    );

    -- Log successful sync initiation
    RAISE NOTICE '[JWT_SYNC] Successfully initiated JWT sync for user % (role=%, plan=%, tenant=%)', 
      p_user_id, 
      v_access_data->>'role',
      v_access_data->>'plan',
      v_access_data->>'tenant_id';
  EXCEPTION
    WHEN OTHERS THEN
      RAISE WARNING '[JWT_SYNC] Failed to call Edge Function for user %: %', p_user_id, SQLERRM;
  END;

EXCEPTION
  WHEN OTHERS THEN
    -- Log error but don't fail the transaction
    RAISE WARNING 'Failed to sync JWT metadata for user %: %', p_user_id, SQLERRM;
END;
$$;

-- ============================================================================
-- 3. Function to sync JWT for all members of a tenant (on plan change)
-- ============================================================================

CREATE OR REPLACE FUNCTION sync_jwt_metadata_for_tenant(p_tenant_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member RECORD;
  v_count INT := 0;
BEGIN
  -- Sync JWT for all active members of the tenant
  FOR v_member IN
    SELECT user_id
    FROM tenant_members
    WHERE tenant_id = p_tenant_id
      AND status = 'active'
  LOOP
    PERFORM sync_jwt_metadata(v_member.user_id);
    v_count := v_count + 1;
  END LOOP;
  
  RAISE NOTICE '[JWT_SYNC] Synced JWT for % members of tenant %', v_count, p_tenant_id;
END;
$$;

-- ============================================================================
-- 4. Triggers to automatically sync JWT on changes
-- ============================================================================

-- Trigger on tenant_members INSERT
CREATE OR REPLACE FUNCTION trigger_sync_jwt_on_membership_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Only sync if status is active
  IF NEW.status = 'active' THEN
    RAISE NOTICE '[JWT_SYNC] Trigger: tenant_members INSERT for user %, role=%, tenant=%', 
      NEW.user_id, NEW.role, NEW.tenant_id;
    PERFORM sync_jwt_metadata(NEW.user_id);
  ELSE
    RAISE NOTICE '[JWT_SYNC] Trigger: tenant_members INSERT skipped (status=%, not active)', NEW.status;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sync_jwt_on_membership_insert
  AFTER INSERT ON tenant_members
  FOR EACH ROW
  WHEN (NEW.status = 'active')
  EXECUTE FUNCTION trigger_sync_jwt_on_membership_insert();

-- Trigger on tenant_members UPDATE
CREATE OR REPLACE FUNCTION trigger_sync_jwt_on_membership_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Sync if role or status changed
  IF (OLD.role IS DISTINCT FROM NEW.role) OR 
     (OLD.status IS DISTINCT FROM NEW.status) OR
     (OLD.tenant_id IS DISTINCT FROM NEW.tenant_id) THEN
    RAISE NOTICE '[JWT_SYNC] Trigger: tenant_members UPDATE for user % - role: % -> %, status: % -> %, tenant: % -> %', 
      NEW.user_id, 
      OLD.role, NEW.role,
      OLD.status, NEW.status,
      OLD.tenant_id, NEW.tenant_id;
    -- Sync for both old and new to handle tenant changes
    IF OLD.user_id IS NOT NULL THEN
      PERFORM sync_jwt_metadata(OLD.user_id);
    END IF;
    IF NEW.user_id IS NOT NULL AND NEW.user_id != OLD.user_id THEN
      PERFORM sync_jwt_metadata(NEW.user_id);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sync_jwt_on_membership_update
  AFTER UPDATE ON tenant_members
  FOR EACH ROW
  WHEN (
    (OLD.role IS DISTINCT FROM NEW.role) OR 
    (OLD.status IS DISTINCT FROM NEW.status) OR
    (OLD.tenant_id IS DISTINCT FROM NEW.tenant_id)
  )
  EXECUTE FUNCTION trigger_sync_jwt_on_membership_update();

-- Trigger on tenant_members DELETE
CREATE OR REPLACE FUNCTION trigger_sync_jwt_on_membership_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Sync to remove tenant access
  RAISE NOTICE '[JWT_SYNC] Trigger: tenant_members DELETE for user %, role=%, tenant=%', 
    OLD.user_id, OLD.role, OLD.tenant_id;
  PERFORM sync_jwt_metadata(OLD.user_id);
  RETURN OLD;
END;
$$;

CREATE TRIGGER sync_jwt_on_membership_delete
  AFTER DELETE ON tenant_members
  FOR EACH ROW
  EXECUTE FUNCTION trigger_sync_jwt_on_membership_delete();

-- Trigger on tenants UPDATE (plan changes)
CREATE OR REPLACE FUNCTION trigger_sync_jwt_on_plan_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_member_count INT;
BEGIN
  -- If plan changed, sync all members
  IF OLD.plan IS DISTINCT FROM NEW.plan THEN
    SELECT COUNT(*) INTO v_member_count
    FROM tenant_members
    WHERE tenant_id = NEW.id AND status = 'active';
    
    RAISE NOTICE '[JWT_SYNC] Trigger: tenants UPDATE - plan changed from % to % for tenant % (syncing % members)', 
      OLD.plan, NEW.plan, NEW.id, v_member_count;
    PERFORM sync_jwt_metadata_for_tenant(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sync_jwt_on_plan_change
  AFTER UPDATE ON tenants
  FOR EACH ROW
  WHEN (OLD.plan IS DISTINCT FROM NEW.plan)
  EXECUTE FUNCTION trigger_sync_jwt_on_plan_change();

-- ============================================================================
-- 5. Helper function to manually trigger JWT sync (for testing/migration)
-- ============================================================================

CREATE OR REPLACE FUNCTION sync_jwt_for_user(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_access_data JSONB;
BEGIN
  v_access_data := compute_user_access(p_user_id);
  PERFORM sync_jwt_metadata(p_user_id);
  RETURN jsonb_build_object(
    'success', true,
    'user_id', p_user_id,
    'access_data', v_access_data
  );
END;
$$;

-- ============================================================================
-- 6. Grant permissions
-- ============================================================================

-- Allow authenticated users to trigger sync for themselves (optional)
-- GRANT EXECUTE ON FUNCTION sync_jwt_for_user(UUID) TO authenticated;

COMMENT ON FUNCTION compute_user_access(UUID) IS 'Computes access data (role, plan, features) for a user from database';
COMMENT ON FUNCTION sync_jwt_metadata(UUID) IS 'Syncs user access data to Supabase Auth app_metadata';
COMMENT ON FUNCTION sync_jwt_metadata_for_tenant(UUID) IS 'Syncs JWT for all members of a tenant';
COMMENT ON FUNCTION sync_jwt_for_user(UUID) IS 'Manually trigger JWT sync for a user (for testing/migration)';
