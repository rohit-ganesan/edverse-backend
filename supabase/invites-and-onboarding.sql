-- ============================================================================
-- Onboarding drafts + Tenant invites, verification and redemption RPCs, RLS
-- This script is idempotent where possible.
-- ============================================================================

-- Ensure pgcrypto for gen_random_uuid
create extension if not exists pgcrypto;

-- updated_at trigger
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end$$;

-- ----------------------------------------------------------------------------
-- 1) Onboarding drafts: one row per user, safe to autosave UI state
-- ----------------------------------------------------------------------------
create table if not exists public.onboarding_drafts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  step int not null default 1 check (step between 1 and 5),
  payload jsonb not null default '{}'::jsonb,
  tenant_hint uuid null,
  invite_code text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_onboarding_drafts_u on public.onboarding_drafts;
create trigger trg_onboarding_drafts_u
before update on public.onboarding_drafts
for each row execute function public.set_updated_at();

alter table public.onboarding_drafts enable row level security;
revoke all on public.onboarding_drafts from anon, authenticated;

drop policy if exists onboarding_draft_self_select on public.onboarding_drafts;
create policy onboarding_draft_self_select on public.onboarding_drafts
for select using (user_id = auth.uid());

drop policy if exists onboarding_draft_self_insert on public.onboarding_drafts;
create policy onboarding_draft_self_insert on public.onboarding_drafts
for insert with check (user_id = auth.uid());

drop policy if exists onboarding_draft_self_update on public.onboarding_drafts;
create policy onboarding_draft_self_update on public.onboarding_drafts
for update using (user_id = auth.uid());

drop policy if exists onboarding_draft_self_delete on public.onboarding_drafts;
create policy onboarding_draft_self_delete on public.onboarding_drafts
for delete using (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 2) Tenant invites: short codes granting role in tenant, with usage/expiry
-- ----------------------------------------------------------------------------
create table if not exists public.tenant_invites (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  role text not null check (role in ('owner','admin','teacher','admissions','finance','parent','student')),
  email text null,
  code text not null unique,
  max_uses int null check (max_uses is null or max_uses >= 1),
  used_count int not null default 0 check (used_count >= 0),
  expires_at timestamptz null,
  status text not null default 'active' check (status in ('active','revoked','exhausted','expired')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_invites_updated_at on public.tenant_invites;
create trigger trg_invites_updated_at
before update on public.tenant_invites
for each row execute function public.set_updated_at();

create index if not exists tenant_invites_tenant_idx on public.tenant_invites(tenant_id);
create index if not exists tenant_invites_lower_code_idx on public.tenant_invites(lower(code));
create index if not exists tenant_invites_status_idx on public.tenant_invites(status) where status <> 'revoked';

-- Optional: case-insensitive uniqueness for codes
create unique index if not exists tenant_invites_code_lower_uidx
  on public.tenant_invites (lower(code));

-- helper: generate short friendly code (A-Z2-9)
create or replace function public.gen_join_code(p_len int default 8)
returns text language plpgsql as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  out_code text := '';
  i int;
begin
  if p_len < 6 or p_len > 16 then
    raise exception 'code length out of bounds (6..16)';
  end if;
  for i in 1..p_len loop
    out_code := out_code || substr(alphabet, 1 + floor(random()*length(alphabet))::int, 1);
  end loop;
  return out_code;
end$$;

-- view of active invites
create or replace view public.active_tenant_invites as
select ti.*
from public.tenant_invites ti
where ti.status = 'active'
  and (ti.expires_at is null or ti.expires_at > now())
  and (ti.max_uses is null or ti.used_count < ti.max_uses);

-- create code RPC (auth via auth.uid() being owner/admin in tenant_members)
create or replace function public.create_join_code_rpc(
  p_tenant uuid,
  p_role text,
  p_email text default null,
  p_max_uses int default null,
  p_expires_at timestamptz default null,
  p_code_len int default 8
)
returns public.tenant_invites
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member_role text;
  v_code text;
  v_row public.tenant_invites;
begin
  select tm.role into v_member_role
  from public.tenant_members tm
  where tm.tenant_id = p_tenant
    and tm.user_id = auth.uid()
    and tm.status = 'active'
  limit 1;

  if v_member_role is null or v_member_role not in ('owner','admin') then
    raise exception 'FORBIDDEN';
  end if;

  if p_role not in ('owner','admin','teacher','admissions','finance','parent','student') then
    raise exception 'invalid role';
  end if;

  loop
    v_code := public.gen_join_code(p_code_len);
    exit when not exists(select 1 from public.tenant_invites where code = v_code);
  end loop;

  insert into public.tenant_invites(
    tenant_id, created_by, role, email, code, max_uses, expires_at, status
  ) values (
    p_tenant, auth.uid(), p_role, (case when p_email is null then null else lower(p_email) end),
    v_code, p_max_uses, p_expires_at, 'active'
  ) returning * into v_row;

  return v_row;
end$$;

-- verify code RPC
create or replace function public.verify_join_code_rpc(p_code text)
returns table(
  tenant_id uuid,
  tenant_name text,
  role text,
  requires_email boolean,
  expires_at timestamptz,
  remaining_uses int
)
language sql
stable
security definer
set search_path = public
as $$
  with c as (
    select ti.*, t.name as tenant_name
    from public.active_tenant_invites ti
    join public.tenants t on t.id = ti.tenant_id
    where lower(ti.code) = lower(p_code)
  )
  select
    c.tenant_id,
    c.tenant_name,
    c.role,
    (c.email is not null) as requires_email,
    c.expires_at,
    case when c.max_uses is null then null else greatest(c.max_uses - c.used_count, 0) end as remaining_uses
  from c;
$$;

-- redeem code TX
create or replace function public.redeem_join_code_tx(
  p_code text,
  p_expected_email text default null
)
returns public.tenant_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.tenant_invites;
  v_member public.tenant_members;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'unauthenticated';
  end if;

  select * into v_inv from public.tenant_invites where lower(code) = lower(p_code) for update;
  if not found then raise exception 'invalid_code'; end if;

  if v_inv.status <> 'active' then raise exception 'code_not_active'; end if;
  if v_inv.expires_at is not null and v_inv.expires_at <= now() then
    update public.tenant_invites set status = 'expired' where id = v_inv.id;
    raise exception 'code_expired';
  end if;
  if v_inv.max_uses is not null and v_inv.used_count >= v_inv.max_uses then
    update public.tenant_invites set status = 'exhausted' where id = v_inv.id;
    raise exception 'code_exhausted';
  end if;

  if v_inv.email is not null then
    if p_expected_email is null or lower(p_expected_email) <> lower(v_inv.email) then
      raise exception 'email_mismatch';
    end if;
  end if;

  -- Unique membership handled by migration (tenant_members_unique)

  insert into public.tenant_members(tenant_id, user_id, role, status)
  values (v_inv.tenant_id, v_uid, v_inv.role, 'active')
  on conflict (tenant_id, user_id) do update set role = excluded.role, status = 'active', updated_at = now();

  select * into v_member from public.tenant_members where tenant_id = v_inv.tenant_id and user_id = v_uid limit 1;
  if v_member is null then raise exception 'membership_insert_failed'; end if;

  update public.tenant_invites
  set used_count = used_count + 1,
      status = case when max_uses is not null and used_count + 1 >= max_uses then 'exhausted' else status end
  where id = v_inv.id;

  return v_member;
end$$;

-- RLS for tenant_invites table
alter table public.tenant_invites enable row level security;
revoke all on public.tenant_invites from anon, authenticated;

drop policy if exists invite_manage_by_owner_admin on public.tenant_invites;
create policy invite_manage_by_owner_admin on public.tenant_invites
for all
using (
  exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = tenant_invites.tenant_id
      and tm.user_id = auth.uid()
      and tm.status = 'active'
      and tm.role in ('owner','admin')
  )
)
with check (
  exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = tenant_invites.tenant_id
      and tm.user_id = auth.uid()
      and tm.status = 'active'
      and tm.role in ('owner','admin')
  )
);


