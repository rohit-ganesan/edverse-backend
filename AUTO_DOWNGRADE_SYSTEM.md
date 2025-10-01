# 🔄 Auto-Downgrade System for Expired Trials

## Overview

This system automatically downgrades tenants with expired trials from `starter` plan to `free` plan when they haven't subscribed to a paid plan.

## Components

### 1. Database Function: `downgrade_expired_trials()`

**Location:** `public.downgrade_expired_trials()`

**Purpose:** Core logic for identifying and downgrading expired trials

**Criteria for Downgrade:**
- Tenant has `plan = 'starter'` (trial plan)
- `trial_ends_at IS NOT NULL`
- `trial_ends_at <= NOW()` (trial has expired)
- No active paid subscription exists in `tenant_subscriptions`

**Actions Performed:**
1. Updates `tenants` table:
   - Sets `plan = 'free'`
   - Sets `trial_ends_at = NULL`
   - Updates `updated_at = NOW()`
2. Logs the event in `audit_logs` table
3. Returns list of downgraded tenants

### 2. Audit Logging

**Table:** `public.audit_logs`

**Fields:**
- `id`: UUID primary key
- `user_id`: NULL (system action)
- `event_type`: 'tenant_downgrade'
- `description`: Human-readable description
- `metadata`: JSON with tenant details
- `created_at`: Timestamp

### 3. Manual Trigger Function

**Location:** `public.trigger_trial_downgrade()`

**Purpose:** Manual execution for testing and admin use

**Returns:** Count of downgraded tenants

### 4. Edge Function: `trigger-trial-downgrade`

**Purpose:** HTTP endpoint for manual triggering

**Authentication:** Requires admin/owner role

**Endpoint:** `POST /functions/v1/trigger-trial-downgrade`

## Scheduling Options

### Option 1: Supabase pg_cron (Recommended)

```sql
-- Enable pg_cron extension (run in Supabase SQL editor)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Schedule daily execution at midnight UTC
SELECT cron.schedule(
    'daily-trial-downgrade',
    '0 0 * * *',
    'SELECT public.downgrade_expired_trials();'
);

-- Check scheduled jobs
SELECT * FROM cron.job;

-- Remove a job if needed
SELECT cron.unschedule('daily-trial-downgrade');
```

### Option 2: External Cron (GitHub Actions, Vercel Cron, etc.)

Create a scheduled job that calls the Edge Function:

```bash
# Example: GitHub Actions workflow
curl -X POST \
  -H "Authorization: Bearer YOUR_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  https://your-project.supabase.co/functions/v1/trigger-trial-downgrade
```

### Option 3: Serverless Cron (Vercel, Netlify, etc.)

```javascript
// Example: Vercel cron job
export default async function handler(req, res) {
  const response = await fetch('https://your-project.supabase.co/functions/v1/trigger-trial-downgrade', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json'
    }
  });
  
  const result = await response.json();
  res.status(200).json(result);
}
```

## Testing

### 1. Manual Database Test

```sql
-- Test the function directly
SELECT * FROM public.downgrade_expired_trials();

-- Check audit logs
SELECT * FROM public.audit_logs 
WHERE event_type = 'tenant_downgrade' 
ORDER BY created_at DESC;
```

### 2. Manual Edge Function Test

```bash
curl -X POST \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  https://your-project.supabase.co/functions/v1/trigger-trial-downgrade
```

### 3. Create Test Data

```sql
-- Create a test tenant with expired trial
INSERT INTO public.tenants (name, plan, status, trial_ends_at)
VALUES ('Test School', 'starter', 'active', NOW() - INTERVAL '1 day');

-- Verify it gets downgraded
SELECT * FROM public.downgrade_expired_trials();
```

## Monitoring

### 1. Check Audit Logs

```sql
-- Recent downgrades
SELECT 
  created_at,
  description,
  metadata->>'tenant_name' as tenant_name,
  metadata->>'previous_plan' as previous_plan,
  metadata->>'new_plan' as new_plan
FROM public.audit_logs 
WHERE event_type = 'tenant_downgrade'
ORDER BY created_at DESC;
```

### 2. Check Current Trial Status

```sql
-- Tenants currently on trial
SELECT 
  id,
  name,
  plan,
  trial_ends_at,
  CASE 
    WHEN trial_ends_at IS NULL THEN 'No trial'
    WHEN trial_ends_at > NOW() THEN 'Active trial'
    ELSE 'Expired trial'
  END as trial_status
FROM public.tenants 
WHERE plan = 'starter' OR trial_ends_at IS NOT NULL;
```

## Security Considerations

1. **Function Security:** `SECURITY DEFINER` ensures proper permissions
2. **Admin Access:** Edge function requires admin/owner role
3. **Audit Trail:** All downgrades are logged with metadata
4. **Idempotent:** Safe to run multiple times

## Troubleshooting

### Common Issues

1. **pg_cron not enabled:** Enable via Supabase dashboard
2. **Permission errors:** Ensure service role has proper access
3. **No downgrades:** Check if tenants have active subscriptions

### Debug Queries

```sql
-- Check for tenants that should be downgraded
SELECT 
  t.id,
  t.name,
  t.plan,
  t.trial_ends_at,
  CASE 
    WHEN t.trial_ends_at <= NOW() THEN 'Should downgrade'
    ELSE 'Still active'
  END as status
FROM public.tenants t
WHERE t.plan = 'starter' 
  AND t.trial_ends_at IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.tenant_subscriptions ts
    WHERE ts.tenant_id = t.id
      AND ts.status = 'active'
      AND ts.plan_key != 'free'
  );
```

## Future Enhancements

1. **Email Notifications:** Send emails before/after downgrade
2. **Grace Period:** Add configurable grace period
3. **Analytics:** Track downgrade patterns
4. **Webhooks:** Notify external systems of downgrades
