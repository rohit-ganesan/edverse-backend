-- EdVerse Monetization Database Schema
-- This schema supports plan-based feature gating and tenant isolation

-- =====================================================
-- TENANTS TABLE
-- =====================================================

CREATE TABLE IF NOT EXISTS tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'starter', 'growth')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'cancelled')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =====================================================
-- TENANT_MEMBERS TABLE
-- =====================================================

CREATE TABLE IF NOT EXISTS tenant_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'teacher', 'finance', 'parent', 'student')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','invited','suspended')),
    class_ids UUID[] DEFAULT '{}',
    student_ids UUID[] DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(tenant_id, user_id)
);

-- =====================================================
-- TENANT_FEATURES TABLE
-- =====================================================

CREATE TABLE IF NOT EXISTS tenant_features (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    feature TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(tenant_id, feature)
);

-- =====================================================
-- INDEXES FOR PERFORMANCE
-- =====================================================

CREATE INDEX IF NOT EXISTS idx_tenants_plan ON tenants(plan);
CREATE INDEX IF NOT EXISTS idx_tenants_status ON tenants(status);
CREATE INDEX IF NOT EXISTS idx_tenant_members_tenant_id ON tenant_members(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_members_user_id ON tenant_members(user_id);
CREATE INDEX IF NOT EXISTS idx_tenant_members_role ON tenant_members(role);
CREATE INDEX IF NOT EXISTS idx_tenant_features_tenant_id ON tenant_features(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_features_feature ON tenant_features(feature);
CREATE INDEX IF NOT EXISTS idx_tenant_features_enabled ON tenant_features(enabled);

-- =====================================================
-- UPDATED_AT TRIGGERS
-- =====================================================

CREATE TRIGGER update_tenants_updated_at 
    BEFORE UPDATE ON tenants 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_tenant_members_updated_at 
    BEFORE UPDATE ON tenant_members 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_tenant_features_updated_at 
    BEFORE UPDATE ON tenant_features 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- =====================================================
-- HELPER FUNCTIONS
-- =====================================================

-- Get current user's tenant ID
CREATE OR REPLACE FUNCTION get_user_tenant_id()
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
AS $$
    SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid();
$$;

-- Get current user's role in their tenant
CREATE OR REPLACE FUNCTION get_user_tenant_role()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
AS $$
    SELECT role FROM tenant_members WHERE user_id = auth.uid();
$$;

-- Check if user has a specific feature enabled
CREATE OR REPLACE FUNCTION user_has_feature(feature_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM tenant_features tf
        JOIN tenant_members tm ON tf.tenant_id = tm.tenant_id
        WHERE tm.user_id = auth.uid() 
        AND tf.feature = feature_name 
        AND tf.enabled = true
    );
$$;

-- =====================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- =====================================================

-- Enable RLS on all tables
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_features ENABLE ROW LEVEL SECURITY;

-- TENANTS POLICIES
-- Users can only see their own tenant
CREATE POLICY "Users can view own tenant" ON tenants
    FOR SELECT USING (
        id = get_user_tenant_id()
    );

-- Only owners can update tenant settings
CREATE POLICY "Owners can update tenant" ON tenants
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM tenant_members 
            WHERE tenant_id = tenants.id 
            AND user_id = auth.uid() 
            AND role = 'owner'
        )
    );

-- TENANT_MEMBERS POLICIES
-- Users can view members of their own tenant
CREATE POLICY "Users can view tenant members" ON tenant_members
    FOR SELECT USING (
        tenant_id = get_user_tenant_id()
    );

-- Admins and owners can manage tenant members
CREATE POLICY "Admins can manage tenant members" ON tenant_members
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM tenant_members tm
            WHERE tm.tenant_id = tenant_members.tenant_id
            AND tm.user_id = auth.uid()
            AND tm.role IN ('owner', 'admin')
        )
    );

-- TENANT_FEATURES POLICIES
-- Users can view features of their own tenant
CREATE POLICY "Users can view tenant features" ON tenant_features
    FOR SELECT USING (
        tenant_id = get_user_tenant_id()
    );

-- Only owners can manage tenant features
CREATE POLICY "Owners can manage tenant features" ON tenant_features
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM tenant_members 
            WHERE tenant_id = tenant_features.tenant_id 
            AND user_id = auth.uid() 
            AND role = 'owner'
        )
    );

-- =====================================================
-- SAMPLE DATA FOR TESTING
-- =====================================================

-- Insert a sample tenant
INSERT INTO tenants (id, name, plan, status) VALUES 
('550e8400-e29b-41d4-a716-446655440000', 'EdVerse Demo School', 'growth', 'active')
ON CONFLICT (id) DO NOTHING;

-- Insert sample tenant members (linking to existing users)
INSERT INTO tenant_members (tenant_id, user_id, role) VALUES 
('550e8400-e29b-41d4-a716-446655440000', '550e8400-e29b-41d4-a716-446655440001', 'owner'),
('550e8400-e29b-41d4-a716-446655440000', '550e8400-e29b-41d4-a716-446655440002', 'admin'),
('550e8400-e29b-41d4-a716-446655440000', '550e8400-e29b-41d4-a716-446655440003', 'teacher'),
('550e8400-e29b-41d4-a716-446655440000', '550e8400-e29b-41d4-a716-446655440008', 'student')
ON CONFLICT (tenant_id, user_id) DO NOTHING;

-- Insert sample tenant features (Growth plan features) - Updated to canonical resource.verb
-- MVP seed (Growth: analytics only; no fees.online)
INSERT INTO tenant_features (tenant_id, feature, enabled) VALUES 
('550e8400-e29b-41d4-a716-446655440000', 'attendance.view', true),
('550e8400-e29b-41d4-a716-446655440000', 'attendance.record', true),
('550e8400-e29b-41d4-a716-446655440000', 'results.view', true),
('550e8400-e29b-41d4-a716-446655440000', 'classes.view', true),
('550e8400-e29b-41d4-a716-446655440000', 'courses.view', true),
('550e8400-e29b-41d4-a716-446655440000', 'students.view', true),
('550e8400-e29b-41d4-a716-446655440000', 'fees.view', true),
-- Removed fees.online from MVP
('550e8400-e29b-41d4-a716-446655440000', 'notices.view', true),
('550e8400-e29b-41d4-a716-446655440000', 'notices.send', true),
-- Keep only analytics.view per MVP
('550e8400-e29b-41d4-a716-446655440000', 'analytics.view', true),
('550e8400-e29b-41d4-a716-446655440000', 'portal.parent', true),
('550e8400-e29b-41d4-a716-446655440000', 'api.read', true)
ON CONFLICT (tenant_id, feature) DO NOTHING;

-- =====================================================
-- RLS POLICIES - MVP SAFETY GUARDS
-- =====================================================

-- Prevent writes on Free plan for core tables (backstop against client-side bypasses)
-- This assumes your main tables (students, courses, classes, etc.) have tenant_id columns

-- Example RLS policy for students table (adapt for your actual schema)
-- CREATE POLICY "no_writes_on_free_students" ON students
--   FOR INSERT, UPDATE, DELETE
--   USING (
--     EXISTS (
--       SELECT 1 FROM tenants t 
--       JOIN tenant_members tm ON t.id = tm.tenant_id 
--       WHERE tm.user_id = auth.uid() 
--         AND tm.tenant_id = students.tenant_id 
--         AND t.plan != 'free'
--     )
--   );

-- Example for courses table
-- CREATE POLICY "no_writes_on_free_courses" ON courses
--   FOR INSERT, UPDATE, DELETE
--   USING (
--     EXISTS (
--       SELECT 1 FROM tenants t 
--       JOIN tenant_members tm ON t.id = tm.tenant_id 
--       WHERE tm.user_id = auth.uid() 
--         AND tm.tenant_id = courses.tenant_id 
--         AND t.plan != 'free'
--     )
--   );

-- NOTE: Uncomment and adapt these policies for your actual table schema
-- Replace 'students.tenant_id' and 'courses.tenant_id' with your actual foreign key columns
