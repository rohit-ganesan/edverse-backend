-- ============================================================================
-- Seed: Test Tenant and helper to attach a user as active member
-- Usage:
--   select public.ensure_test_tenant_membership('<USER_UUID>'::uuid, 'owner');
-- ============================================================================

do $$
begin
  if not exists (select 1 from public.tenants where name = 'EdVerse Test Tenant') then
    insert into public.tenants (name, plan, status) values ('EdVerse Test Tenant','free','active');
  end if;
end$$;

create or replace function public.ensure_test_tenant_membership(p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid;
  v_role text := lower(p_role);
begin
  select id into v_tenant from public.tenants where name = 'EdVerse Test Tenant' limit 1;
  if v_tenant is null then
    raise exception 'Test tenant not found';
  end if;

  if v_role not in ('owner','admin','teacher','finance','parent','student') then
    raise exception 'Invalid role %', p_role;
  end if;

  insert into public.tenant_members (tenant_id, user_id, role, status)
  values (v_tenant, p_user, v_role, 'active')
  on conflict (tenant_id, user_id) do update set role = excluded.role, status = 'active', updated_at = now();
end$$;

grant execute on function public.ensure_test_tenant_membership(uuid, text) to authenticated;


