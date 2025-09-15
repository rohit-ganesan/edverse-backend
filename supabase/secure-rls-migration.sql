-- ============================================================================
-- EdVerse: Secure Tenant-Scoped RLS Migration (Clean Slate)
-- ============================================================================
-- What this does (idempotent where possible):
-- 1) Adds tenant_members.status column expected by code (active/invited/suspended)
-- 2) Creates tenant_feature_grants table + RLS
-- 3) Adds helper functions: has_active_membership, has_tenant_role
-- 4) Tightens RLS for tenants, tenant_members, tenant_features, tenant_feature_grants
-- 5) Creates ensure_profile() RPC to upsert public.users for the caller
-- 6) Drops unsafe policies on tenant tables and replaces them
--
-- Note: Domain tables (courses, students, etc.) are NOT modified here to avoid breaking
-- existing data flows until tenant_id backfills are complete. A separate optional section
-- is provided at the bottom to apply once tenant_id is present on those tables.
-- ============================================================================

-- Ensure needed extensions
create extension if not exists pgcrypto;
create extension if not exists "uuid-ossp";

-- ============================================================================
-- 1) Schema adjustments
-- ============================================================================

-- Add status column to tenant_members if missing
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tenant_members' and column_name = 'status'
  ) then
    alter table public.tenant_members
      add column status text not null default 'active',
      add constraint tenant_members_status_chk check (status in ('active','invited','suspended'));
  end if;
end$$;

create index if not exists idx_tenant_members_status on public.tenant_members(status);

-- Create tenant_feature_grants table if missing
create table if not exists public.tenant_feature_grants (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  feature text not null,
  reason text null,
  starts_at timestamptz not null default now(),
  expires_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenant_feature_grants_time_chk check (expires_at is null or expires_at > starts_at)
);

create index if not exists idx_tfg_tenant on public.tenant_feature_grants(tenant_id);
create index if not exists idx_tfg_feature on public.tenant_feature_grants(feature);
create index if not exists idx_tfg_active on public.tenant_feature_grants(tenant_id, feature, starts_at, expires_at);

-- Generic updated_at trigger
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end$$;

drop trigger if exists trg_tfg_updated_at on public.tenant_feature_grants;
create trigger trg_tfg_updated_at
  before update on public.tenant_feature_grants
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 2) Helper functions for RLS
-- ============================================================================

-- Active membership in a tenant
create or replace function public.has_active_membership(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = p_tenant
      and tm.user_id = auth.uid()
      and tm.status = 'active'
  );
$$;

-- Has one of the roles in the given tenant
create or replace function public.has_tenant_role(p_tenant uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = p_tenant
      and tm.user_id = auth.uid()
      and tm.status = 'active'
      and tm.role = any(p_roles)
  );
$$;

grant execute on function public.has_active_membership(uuid) to authenticated;
grant execute on function public.has_tenant_role(uuid, text[]) to authenticated;

-- ============================================================================
-- 3) Tight RLS for tenant-related tables
-- ============================================================================

-- Enable RLS
alter table public.tenants enable row level security;
alter table public.tenant_members enable row level security;
alter table public.tenant_features enable row level security;
alter table public.tenant_feature_grants enable row level security;

-- Drop existing tenant-related policies (idempotent)
do $$
begin
  execute 'drop policy if exists "Users can read own tenant" on public.tenants';
  execute 'drop policy if exists "Users can view own tenant" on public.tenants';
  execute 'drop policy if exists "Only owners can update plan" on public.tenants';
  execute 'drop policy if exists "Owners and admins can update tenant" on public.tenants';

  execute 'drop policy if exists "Service role bypass" on public.tenant_members';
  execute 'drop policy if exists tenant_members_insert_own on public.tenant_members';
  execute 'drop policy if exists tenant_members_select_own on public.tenant_members';
  execute 'drop policy if exists tenant_members_update_own on public.tenant_members';

  execute 'drop policy if exists "Users can view tenant members" on public.tenant_members';
  execute 'drop policy if exists "Admins can manage tenant members" on public.tenant_members';

  execute 'drop policy if exists "Owners and admins can manage features" on public.tenant_features';
  execute 'drop policy if exists "Users can read tenant features" on public.tenant_features';
end$$;

-- Tenants: members can read their tenant; owner/admin can update
create policy tenants_read_by_members on public.tenants
  for select using (
    public.has_active_membership(tenants.id)
  );

create policy tenants_update_by_owner_admin on public.tenants
  for update using (
    public.has_tenant_role(tenants.id, array['owner','admin'])
  );

-- Strongly consider revoking client updates and using Edge functions only:
-- revoke update on public.tenants from anon, authenticated;

-- Tenant members: 
-- SELECT: users can read own row OR owner/admin can read all rows for their tenant
create policy tenant_members_select on public.tenant_members
  for select using (
    (tenant_members.user_id = auth.uid())
    or public.has_tenant_role(tenant_members.tenant_id, array['owner','admin'])
  );

-- INSERT/UPDATE/DELETE: only owner/admin of that tenant
create policy tenant_members_write on public.tenant_members
  for all using (
    public.has_tenant_role(tenant_members.tenant_id, array['owner','admin'])
  ) with check (
    public.has_tenant_role(tenant_members.tenant_id, array['owner','admin'])
  );

-- Optionally prevent self-serve inserts/updates by regular users entirely
revoke insert, update, delete on public.tenant_members from anon, authenticated;
grant select on public.tenant_members to authenticated;

-- Tenant features: members read; owner/admin write
create policy tenant_features_select on public.tenant_features
  for select using (
    public.has_active_membership(tenant_features.tenant_id)
  );

create policy tenant_features_write on public.tenant_features
  for all using (
    public.has_tenant_role(tenant_features.tenant_id, array['owner','admin'])
  ) with check (
    public.has_tenant_role(tenant_features.tenant_id, array['owner','admin'])
  );

-- Tenant feature grants: members read; owner/admin write
create policy tenant_feature_grants_select on public.tenant_feature_grants
  for select using (
    public.has_active_membership(tenant_feature_grants.tenant_id)
  );

create policy tenant_feature_grants_write on public.tenant_feature_grants
  for all using (
    public.has_tenant_role(tenant_feature_grants.tenant_id, array['owner','admin'])
  ) with check (
    public.has_tenant_role(tenant_feature_grants.tenant_id, array['owner','admin'])
  );

-- ============================================================================
-- 4) ensure_profile() RPC
-- ============================================================================

-- Upserts the caller into public.users and returns the row
create or replace function public.ensure_profile()
returns public.users
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user public.users;
begin
  -- Insert if missing
  insert into public.users (id, email, created_at, updated_at)
  values (auth.uid(), null, now(), now())
  on conflict (id) do nothing;

  -- Update basic fields from JWT if available
  update public.users
    set
      email = coalesce(email, (auth.jwt() ->> 'email')),
      updated_at = now()
  where id = auth.uid();

  select * into v_user from public.users where id = auth.uid();
  return v_user;
end$$;

grant execute on function public.ensure_profile() to authenticated;

-- Ensure users table RLS allows self-select/update (keep minimal)
alter table public.users enable row level security;
drop policy if exists users_select_self on public.users;
drop policy if exists users_update_self on public.users;
create policy users_select_self on public.users for select using (id = auth.uid());
create policy users_update_self on public.users for update using (id = auth.uid());
revoke insert, update, delete on public.users from anon, authenticated;
grant update (email) on public.users to authenticated; -- minimal safe grant

-- ============================================================================
-- 5) OPTIONAL: Domain table lockdown templates (run AFTER tenant_id backfills)
-- ============================================================================
-- Example for courses:
-- alter table public.courses enable row level security;
-- drop policy if exists courses_select_all_auth on public.courses;
-- create policy courses_select_by_membership on public.courses
--   for select using (
--     public.has_active_membership(courses.tenant_id)
--   );
-- create policy courses_write_admin_teacher on public.courses
--   for insert, update, delete using (
--     public.has_tenant_role(courses.tenant_id, array['owner','admin','teacher'])
--   ) with check (
--     public.has_tenant_role(courses.tenant_id, array['owner','admin','teacher'])
--   );

-- Repeat similarly for students, classes, attendance, grades, assignments, submissions, notifications, events.

-- ============================================================================
-- Done
-- ============================================================================


