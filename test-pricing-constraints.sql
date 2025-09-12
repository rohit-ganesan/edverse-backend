-- ============================================================================
-- PRICING SYSTEM VALIDATION TESTS
-- ============================================================================
-- Comprehensive test suite for all pricing constraints and functionality
-- Run after applying production hardening
-- ============================================================================

-- ============================================================================
-- SETUP: Create test data
-- ============================================================================

-- Ensure we have clean test state
delete from public.price_versions where version > 1;
delete from public.tenant_subscriptions where id in (
  select ts.id from public.tenant_subscriptions ts
  join public.tenants t on t.id = ts.tenant_id
  where t.name like 'Test%'
);
delete from public.billing_events where tenant_id in (
  select id from public.tenants where name like 'Test%'
);

-- Create test tenant
insert into public.tenants (id, name, plan, created_at)
values ('00000000-0000-0000-0000-000000000001', 'Test Tenant', 'free', now())
on conflict (id) do update set name = excluded.name, plan = excluded.plan;

-- ============================================================================
-- TEST 1: CONSTRAINT VALIDATION
-- ============================================================================

do $$
declare
  v_test_result text := '';
  v_error_message text;
begin
  raise notice '=== Testing Price Version Constraints ===';
  
  -- Test 1.1: Should succeed - non-overlapping future price
  begin
    insert into public.price_versions(
      plan_id, currency, region, amount_cents, billing_period, 
      trial_days, version, effective_from
    )
    select id, 'USD', null, 4900, 'month', 7, 2, now() + interval '1 day' 
    from public.plans where key='starter';
    
    raise notice '✅ Test 1.1 PASSED: Non-overlapping future price created';
  exception when others then
    raise notice '❌ Test 1.1 FAILED: %', sqlerrm;
  end;

  -- Test 1.2: Should FAIL - overlapping active price window
  begin
    insert into public.price_versions(
      plan_id, currency, region, amount_cents, billing_period, 
      trial_days, version, effective_from, effective_to
    )
    select id, 'USD', null, 5100, 'month', 7, 3, now() - interval '1 hour', null 
    from public.plans where key='starter';
    
    raise notice '❌ Test 1.2 FAILED: Should have prevented overlapping prices';
  exception when others then
    if sqlerrm like '%price_versions_no_overlap%' then
      raise notice '✅ Test 1.2 PASSED: Overlapping constraint working - %', sqlerrm;
    else
      raise notice '❌ Test 1.2 FAILED: Wrong error - %', sqlerrm;
    end if;
  end;

  -- Test 1.3: Should succeed - different region
  begin
    insert into public.price_versions(
      plan_id, currency, region, amount_cents, billing_period, 
      trial_days, version, effective_from
    )
    select id, 'USD', 'IN', 2500, 'month', 14, 1, now() 
    from public.plans where key='starter';
    
    raise notice '✅ Test 1.3 PASSED: Different region price created';
  exception when others then
    raise notice '❌ Test 1.3 FAILED: %', sqlerrm;
  end;

  -- Test 1.4: Should succeed - different period
  begin
    insert into public.price_versions(
      plan_id, currency, region, amount_cents, billing_period, 
      trial_days, version, effective_from
    )
    select id, 'USD', null, 29000, 'year', 14, 1, now() 
    from public.plans where key='starter';
    
    raise notice '✅ Test 1.4 PASSED: Different period price created';
  exception when others then
    raise notice '❌ Test 1.4 FAILED: %', sqlerrm;
  end;

  -- Test 1.5: Should succeed - inactive price can overlap
  begin
    insert into public.price_versions(
      plan_id, currency, region, amount_cents, billing_period, 
      trial_days, version, effective_from, is_active
    )
    select id, 'USD', null, 5500, 'month', 7, 4, now(), false 
    from public.plans where key='starter';
    
    raise notice '✅ Test 1.5 PASSED: Inactive overlapping price allowed';
  exception when others then
    raise notice '❌ Test 1.5 FAILED: %', sqlerrm;
  end;

end$$;

-- ============================================================================
-- TEST 2: FUNCTION VALIDATION
-- ============================================================================

do $$
declare
  v_price_id uuid;
  v_sub public.tenant_subscriptions;
  v_tenant_id uuid := '00000000-0000-0000-0000-000000000001';
begin
  raise notice '';
  raise notice '=== Testing Helper Functions ===';
  
  -- Test 2.1: get_best_price_version
  select public.get_best_price_version('starter', 'USD', null, 'month', now()) 
  into v_price_id;
  
  if v_price_id is not null then
    raise notice '✅ Test 2.1 PASSED: get_best_price_version returned %', v_price_id;
  else
    raise notice '❌ Test 2.1 FAILED: get_best_price_version returned null';
  end if;

  -- Test 2.2: start_subscription_tx basic functionality
  begin
    select public.start_subscription_tx(
      v_tenant_id, 'starter', 'USD', null, 'month', null, 'test-key-1'
    ) into v_sub;
    
    if v_sub.id is not null then
      raise notice '✅ Test 2.2 PASSED: start_subscription_tx created subscription %', v_sub.id;
    else
      raise notice '❌ Test 2.2 FAILED: start_subscription_tx returned null';
    end if;
  exception when others then
    raise notice '❌ Test 2.2 FAILED: %', sqlerrm;
  end;

  -- Test 2.3: Idempotency with same parameters
  begin
    select public.start_subscription_tx(
      v_tenant_id, 'starter', 'USD', null, 'month', null, 'test-key-1'
    ) into v_sub;
    
    raise notice '✅ Test 2.3 PASSED: Idempotency with same params worked';
  exception when others then
    raise notice '❌ Test 2.3 FAILED: %', sqlerrm;
  end;

  -- Test 2.4: Idempotency with different parameters (should fail)
  begin
    select public.start_subscription_tx(
      v_tenant_id, 'growth', 'USD', null, 'month', null, 'test-key-1'
    ) into v_sub;
    
    raise notice '❌ Test 2.4 FAILED: Should have rejected different parameters';
  exception when others then
    if sqlerrm like '%different parameters%' then
      raise notice '✅ Test 2.4 PASSED: Idempotency parameter validation working';
    else
      raise notice '❌ Test 2.4 FAILED: Wrong error - %', sqlerrm;
    end if;
  end;

end$$;

-- ============================================================================
-- TEST 3: INPUT VALIDATION
-- ============================================================================

do $$
declare
  v_sub public.tenant_subscriptions;
  v_tenant_id uuid := '00000000-0000-0000-0000-000000000001';
begin
  raise notice '';
  raise notice '=== Testing Input Validation ===';
  
  -- Test 3.1: Invalid currency
  begin
    select public.start_subscription_tx(
      v_tenant_id, 'starter', 'INVALID', null, 'month', null, 'test-key-2'
    ) into v_sub;
    
    raise notice '❌ Test 3.1 FAILED: Should have rejected invalid currency';
  exception when others then
    if sqlerrm like '%Invalid currency%' then
      raise notice '✅ Test 3.1 PASSED: Currency validation working';
    else
      raise notice '❌ Test 3.1 FAILED: Wrong error - %', sqlerrm;
    end if;
  end;

  -- Test 3.2: Invalid region
  begin
    select public.start_subscription_tx(
      v_tenant_id, 'starter', 'USD', 'INVALID', 'month', null, 'test-key-3'
    ) into v_sub;
    
    raise notice '❌ Test 3.2 FAILED: Should have rejected invalid region';
  exception when others then
    if sqlerrm like '%Invalid region%' then
      raise notice '✅ Test 3.2 PASSED: Region validation working';
    else
      raise notice '❌ Test 3.2 FAILED: Wrong error - %', sqlerrm;
    end if;
  end;

  -- Test 3.3: Invalid period
  begin
    select public.start_subscription_tx(
      v_tenant_id, 'starter', 'USD', null, 'invalid', null, 'test-key-4'
    ) into v_sub;
    
    raise notice '❌ Test 3.3 FAILED: Should have rejected invalid period';
  exception when others then
    if sqlerrm like '%Invalid billing period%' then
      raise notice '✅ Test 3.3 PASSED: Period validation working';
    else
      raise notice '❌ Test 3.3 FAILED: Wrong error - %', sqlerrm;
    end if;
  end;

  -- Test 3.4: Invalid plan
  begin
    select public.start_subscription_tx(
      v_tenant_id, 'invalid', 'USD', null, 'month', null, 'test-key-5'
    ) into v_sub;
    
    raise notice '❌ Test 3.4 FAILED: Should have rejected invalid plan';
  exception when others then
    if sqlerrm like '%Plan not found%' then
      raise notice '✅ Test 3.4 PASSED: Plan validation working';
    else
      raise notice '❌ Test 3.4 FAILED: Wrong error - %', sqlerrm;
    end if;
  end;

end$$;

-- ============================================================================
-- TEST 4: REGIONAL PRICING LOGIC
-- ============================================================================

do $$
declare
  v_price_id uuid;
  v_global_price_id uuid;
  v_in_price_id uuid;
begin
  raise notice '';
  raise notice '=== Testing Regional Pricing Logic ===';
  
  -- Get global price (region = null)
  select public.get_best_price_version('starter', 'USD', null, 'month', now()) 
  into v_global_price_id;
  
  -- Get India-specific price (should exist from our test data)
  select public.get_best_price_version('starter', 'USD', 'IN', 'month', now()) 
  into v_in_price_id;
  
  if v_global_price_id is not null and v_in_price_id is not null then
    if v_global_price_id <> v_in_price_id then
      raise notice '✅ Test 4.1 PASSED: Regional pricing working (global: %, IN: %)', 
        v_global_price_id, v_in_price_id;
    else
      raise notice '❌ Test 4.1 FAILED: Regional and global prices are the same';
    end if;
  else
    raise notice '❌ Test 4.1 FAILED: Missing price versions (global: %, IN: %)', 
      v_global_price_id, v_in_price_id;
  end if;

  -- Test fallback to global when region not available
  select public.get_best_price_version('starter', 'USD', 'GB', 'month', now()) 
  into v_price_id;
  
  if v_price_id = v_global_price_id then
    raise notice '✅ Test 4.2 PASSED: Fallback to global pricing working';
  else
    raise notice '❌ Test 4.2 FAILED: Should have fallen back to global price';
  end if;

end$$;

-- ============================================================================
-- TEST 5: AUDIT VIEWS
-- ============================================================================

do $$
declare
  v_count int;
begin
  raise notice '';
  raise notice '=== Testing Audit Views ===';
  
  -- Test pricing_audit view
  select count(*) into v_count from public.pricing_audit;
  if v_count > 0 then
    raise notice '✅ Test 5.1 PASSED: pricing_audit view has % rows', v_count;
  else
    raise notice '❌ Test 5.1 FAILED: pricing_audit view is empty';
  end if;
  
  -- Test subscription_health view
  select count(*) into v_count from public.subscription_health;
  if v_count > 0 then
    raise notice '✅ Test 5.2 PASSED: subscription_health view has % rows', v_count;
  else
    raise notice '❌ Test 5.2 FAILED: subscription_health view is empty';
  end if;

end$$;

-- ============================================================================
-- TEST 6: TENANT CONSTRAINTS
-- ============================================================================

do $$
begin
  raise notice '';
  raise notice '=== Testing Tenant Constraints ===';
  
  -- Test valid plan
  begin
    update public.tenants 
    set plan = 'growth' 
    where id = '00000000-0000-0000-0000-000000000001';
    
    raise notice '✅ Test 6.1 PASSED: Valid plan update allowed';
  exception when others then
    raise notice '❌ Test 6.1 FAILED: %', sqlerrm;
  end;
  
  -- Test invalid plan
  begin
    update public.tenants 
    set plan = 'invalid' 
    where id = '00000000-0000-0000-0000-000000000001';
    
    raise notice '❌ Test 6.2 FAILED: Should have rejected invalid plan';
  exception when others then
    if sqlerrm like '%tenants_plan_valid%' then
      raise notice '✅ Test 6.2 PASSED: Tenant plan constraint working';
    else
      raise notice '❌ Test 6.2 FAILED: Wrong error - %', sqlerrm;
    end if;
  end;

end$$;

-- ============================================================================
-- CLEANUP TEST DATA
-- ============================================================================

-- Clean up test price versions (keep version 1)
delete from public.price_versions where version > 1;

-- Clean up test subscriptions and events
delete from public.tenant_subscriptions where tenant_id = '00000000-0000-0000-0000-000000000001';
delete from public.billing_events where tenant_id = '00000000-0000-0000-0000-000000000001';

-- Reset test tenant plan
update public.tenants 
set plan = 'free' 
where id = '00000000-0000-0000-0000-000000000001';

-- ============================================================================
-- SUMMARY
-- ============================================================================

do $$
begin
  raise notice '';
  raise notice '=== TEST SUMMARY ===';
  raise notice 'All constraint and functionality tests completed.';
  raise notice 'Review the output above for any failures.';
  raise notice '';
  raise notice 'If all tests passed, your pricing system is production-ready! 🚀';
  raise notice '';
  raise notice 'Next steps:';
  raise notice '1. Deploy edge functions to production';
  raise notice '2. Set up monitoring for subscription_health view';
  raise notice '3. Configure Stripe when ready for payments';
  raise notice '4. Set up alerting for constraint violations';
end$$;
