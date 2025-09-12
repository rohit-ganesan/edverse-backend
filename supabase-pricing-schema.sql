-- ============================================================================
-- PRODUCTION-READY PRICING SCHEMA WITH VERSIONING & GRANDFATHERING
-- ============================================================================
-- This schema enables:
-- - Backend-driven pricing (no hardcoded frontend prices)
-- - Price versioning (new prices don't affect existing customers)
-- - Grandfathering (existing customers keep their price forever)
-- - Multi-currency & regional pricing support
-- - Stripe integration ready
-- ============================================================================

-- Ensure required extensions
create extension if not exists pgcrypto;

-- Generic updated_at trigger
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end$$;

-- ============================================================================
-- 1) CORE PRICING TABLES
-- ============================================================================

-- 1) Canonical plans (stable keys your app uses)
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  key text unique not null check (key in ('free','starter','growth')),
  name text not null,
  sort_order int not null default 0,
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_plans_updated_at
before update on public.plans
for each row execute function public.set_updated_at();

-- 2) Versioned prices (grandfatherable)
create table if not exists public.price_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete cascade,
  currency text not null,                           -- 'USD','EUR','INR',...
  region text,                                      -- 'US','EU','IN' or null for global
  amount_cents int not null,                        -- 0 for free
  billing_period text not null default 'month',     -- 'month' | 'year'
  trial_days int not null default 7,
  version int not null,                             -- monotonic per (plan,currency,region,period)
  effective_from timestamptz not null,
  effective_to timestamptz,                         -- null = open-ended
  is_active boolean not null default true,          -- soft switch without losing history
  stripe_price_id text,                             -- optional mapping for Stripe
  public_features jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_price_versions unique (plan_id, currency, coalesce(region,''), billing_period, version),
  constraint chk_amount_nonnegative check (amount_cents >= 0),
  constraint chk_period check (billing_period in ('month','year'))
);

create trigger trg_price_versions_updated_at
before update on public.price_versions
for each row execute function public.set_updated_at();

-- Helpful indexes for "what's the current price?"
create index if not exists idx_pv_lookup
  on public.price_versions(plan_id, currency, region, billing_period, is_active, effective_from, effective_to);

-- 3) Subscriptions (locks price_version at purchase time)
create table if not exists public.tenant_subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  plan_id uuid not null references public.plans(id),
  price_version_id uuid not null references public.price_versions(id),
  status text not null check (status in ('trialing','active','past_due','canceled')),
  current_period_start timestamptz not null default now(),
  current_period_end   timestamptz,
  cancel_at timestamptz,
  canceled_at timestamptz,
  stripe_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_one_sub_per_tenant unique (tenant_id)
);

create trigger trg_tenant_subscriptions_updated_at
before update on public.tenant_subscriptions
for each row execute function public.set_updated_at();

-- ============================================================================
-- 2) SEED INITIAL PLANS & USD MONTHLY V1 PRICES
-- ============================================================================

insert into public.plans (key, name, sort_order) values
  ('free','Free',0),
  ('starter','Starter',1),
  ('growth','Growth',2)
on conflict (key) do update set name=excluded.name, sort_order=excluded.sort_order;

-- FREE USD monthly v1
insert into public.price_versions
(plan_id, currency, region, amount_cents, billing_period, version, trial_days, effective_from, public_features)
select id, 'USD', null, 0, 'month', 1, 0, now(),
  '["View students, courses, and classes","View attendance and results","View notices and fees","Basic dashboard"]'::jsonb
from public.plans where key='free'
on conflict do nothing;

-- STARTER USD monthly v1
insert into public.price_versions
(plan_id, currency, region, amount_cents, billing_period, version, trial_days, effective_from, public_features)
select id, 'USD', null, 2900, 'month', 1, 7, now(),
  '["Everything in Free","Record attendance","Enter results and grades","Send notices to students","Invite staff members","Basic integrations","Parent & student portals"]'::jsonb
from public.plans where key='starter'
on conflict do nothing;

-- GROWTH USD monthly v1
insert into public.price_versions
(plan_id, currency, region, amount_cents, billing_period, version, trial_days, effective_from, public_features)
select id, 'USD', null, 9900, 'month', 1, 7, now(),
  '["Everything in Starter","Advanced analytics dashboard","Detailed reporting","Performance insights","Data export capabilities"]'::jsonb
from public.plans where key='growth'
on conflict do nothing;

-- ============================================================================
-- 3) BACKFILL EXISTING TENANTS WITH GRANDFATHERED SUBSCRIPTIONS
-- ============================================================================

-- Helper: resolve plan_id by key and create subscriptions for existing tenants
with plan_ids as (
  select key, id from public.plans
),
current_pv as (
  -- choose best active USD/month price version per plan as of now
  select distinct on (plan_id)
    id as price_version_id, plan_id, currency, billing_period, effective_from
  from public.price_versions
  where currency = 'USD'
    and billing_period = 'month'
    and is_active = true
    and effective_from <= now()
    and (effective_to is null or effective_to > now())
  order by plan_id, effective_from desc, version desc
)
insert into public.tenant_subscriptions
(tenant_id, plan_id, price_version_id, status, current_period_start)
select
  t.id as tenant_id,
  p.id as plan_id,
  pv.price_version_id,
  case when t.plan = 'free' then 'active' else 'active' end as status,
  now()
from public.tenants t
join plan_ids p on p.key = case
  when t.plan in ('free','starter','growth') then t.plan
  else 'free'  -- map unknowns (scale/enterprise) to free or handle separately
end
left join current_pv pv on pv.plan_id = p.id
where not exists (
  select 1 from public.tenant_subscriptions ts where ts.tenant_id = t.id
)
on conflict (tenant_id) do nothing;

-- ============================================================================
-- 4) CONVENIENCE VIEWS
-- ============================================================================

-- What public pricing should the site show right now?
create or replace view public.current_public_pricing as
select
  pl.key as plan_key,
  pl.name as plan_name,
  pv.currency,
  pv.region,
  pv.billing_period,
  pv.amount_cents,
  pv.trial_days,
  pv.version,
  pv.effective_from,
  pv.effective_to,
  pv.public_features,
  pv.id as price_version_id,
  pv.stripe_price_id
from public.plans pl
join lateral (
  select * from public.price_versions pv0
  where pv0.plan_id = pl.id
    and pv0.is_active = true
    and pv0.currency = 'USD'               -- adjust or parameterize in edge fn
    and pv0.billing_period = 'month'
    and pv0.effective_from <= now()
    and (pv0.effective_to is null or pv0.effective_to > now())
  order by (case when pv0.region is null then 0 else 1 end) desc,  -- favor region when present
           pv0.effective_from desc,
           pv0.version desc
  limit 1
) pv on true
where pl.is_public = true
order by pl.sort_order;

-- Each tenant's current locked subscription
create or replace view public.tenant_current_plan as
select
  t.id as tenant_id,
  t.name as tenant_name,
  ts.status,
  pl.key as plan_key,
  pl.name as plan_name,
  pv.currency,
  pv.billing_period,
  pv.amount_cents,
  pv.version,
  ts.current_period_start,
  ts.current_period_end,
  ts.price_version_id,
  pv.public_features
from public.tenants t
left join public.tenant_subscriptions ts on ts.tenant_id = t.id
left join public.price_versions pv on pv.id = ts.price_version_id
left join public.plans pl on pl.id = ts.plan_id;

-- ============================================================================
-- 5) HELPER FUNCTION TO PICK BEST PRICE VERSION
-- ============================================================================

create or replace function public.get_best_price_version(
  in_plan_key text,
  in_currency text,
  in_region text,
  in_period text,
  at_time timestamptz default now()
) returns uuid
language sql stable as $$
  with p as (
    select id from public.plans where key = in_plan_key
  ),
  c as (
    select pv.*
    from public.price_versions pv
    join p on p.id = pv.plan_id
    where pv.currency = upper(in_currency)
      and pv.billing_period = lower(in_period)
      and pv.is_active = true
      and pv.effective_from <= at_time
      and (pv.effective_to is null or pv.effective_to > at_time)
  ),
  ranked as (
    select id,
           case when upper(coalesce(region,'')) = upper(coalesce(in_region,'')) then 2
                when region is null then 1
                else 0 end as region_score,
           effective_from, version
    from c
  )
  select id
  from ranked
  order by region_score desc, effective_from desc, version desc
  limit 1
$$;

-- ============================================================================
-- 6) RLS POLICIES
-- ============================================================================

-- Enable RLS
alter table public.plans enable row level security;
alter table public.price_versions enable row level security;
alter table public.tenant_subscriptions enable row level security;

-- Public pricing pages need read access
create policy plans_read_public
on public.plans for select
to anon, authenticated
using (is_public = true);

create policy prices_read_public
on public.price_versions for select
to anon, authenticated
using (true);  -- safe; only descriptive pricing, not tenant data

-- Tenant subscriptions: only the tenant's members may read
create policy subs_read_own_tenant
on public.tenant_subscriptions for select
to authenticated
using (exists (
  select 1 from public.tenant_members tm
  where tm.tenant_id = tenant_subscriptions.tenant_id
    and tm.user_id = auth.uid()
    and tm.status = 'active'
));

-- ============================================================================
-- NOTES:
-- ============================================================================
-- 1. Grandfathering: tenant_subscriptions.price_version_id locks the price
-- 2. Price changes: Add new price_versions row with higher version
-- 3. Regional pricing: Add rows with specific region codes
-- 4. Annual pricing: Add rows with billing_period='year'
-- 5. Stripe integration: Use stripe_price_id and stripe_subscription_id
-- 6. Frontend: Always fetch pricing via edge functions, never hardcode
-- ============================================================================
